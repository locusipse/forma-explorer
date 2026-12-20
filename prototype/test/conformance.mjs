import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeMachine, replayMachine } from "../conformance.js";
import { compare, extract } from "../observation.js";
import { viewer, fixture } from "./viewer.js";

const example = (name) =>
  JSON.parse(
    readFileSync(
      new URL("../examples/conformance/" + name + ".json", import.meta.url),
    ),
  );
const machine = example("machine");
const rules = example("events");
const bind = { events: rules };
const history = (...indices) =>
  indices.map((i, pos) => {
    const { type, key, outcome } = rules[i];
    return {
      seq: pos + 1,
      type,
      key,
      ...(type === "children.resolved"
        ? { count: 2, succeeded: outcome === "success" ? 2 : 1 }
        : {}),
      ...(type === "interaction.answered" ? { decision: outcome } : {}),
    };
  });
test("structural reachability follows cycles and ignores runtime deviations", () => {
  const value = structuredClone(machine);
  value.steps.at(-1).next.push({ event: "stay", to: "escalated" });
  const path = history(0, 1, 2, 4, 5);
  const result = replayMachine(value, bind, path, false);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(
    result.unreachable.map((s) => s.id),
    ["escalated"],
  );
  assert.ok(result.unvisited.find((s) => s.id === "review"));
  assert.equal(value.steps[0].visits, undefined);
  const changed = replayMachine(
    value,
    { events: [{ type: "test", event: "jump", to: "escalated" }] },
    [{ type: "test" }],
    true,
  );
  assert.equal(changed.issues[0].issue, "Unexpected transition");
  assert.equal(changed.unreachable[0].visits, 1);
  assert.equal(analyzeMachine(value).steps[0].next.length, 1);
});
test("an expected failure can conform, a missing failure edge is reported once", () => {
  const front = [0, 1, 2, 6, 13, 7, 8, 9];
  const ok = replayMachine(
    machine,
    bind,
    history(...front, 10, 15, 16, 17),
    false,
  );
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.steps.find((s) => s.id === "cleanup").next[0].count, 2);
  assert.equal(ok.steps.find((s) => s.id === "resuming").next[0].count, 1);
  for (const [tail, label] of [
    [[11, 16, 17], "Unexpected transition"],
    [[10, 12, 16, 17], "Unhandled failure"],
  ]) {
    const r = replayMachine(machine, bind, history(...front, ...tail), false);
    assert.deepEqual(
      r.issues.map((i) => i.issue),
      [label],
    );
    assert.equal(r.issues[0].from.next.filter((t) => t.deviation).length, 1);
    assert.equal(r.steps.find((s) => s.current).id, "failed");
  }
  assert.equal(
    replayMachine(machine, bind, history(0, 1, 3, 14, 16, 17), false).issues
      .length,
    0,
  );
});
test("unknown outcomes, invalid guards, negative checks and unfinished runs stay distinct", () => {
  const partial = history(0, 1, 2);
  assert.equal(replayMachine(machine, bind, partial, true).issues.length, 0);
  assert.equal(
    replayMachine(machine, bind, partial, false).issues[0].issue,
    "Nonterminal end",
  );
  delete partial[2].succeeded;
  assert.equal(
    replayMachine(machine, bind, partial, true).issues[0].issue,
    "Incomplete evidence",
  );
  const bad = structuredClone(bind);
  bad.events[2].guard = "wrong";
  assert.equal(
    replayMachine(machine, bad, history(0, 1, 2), true).issues[0].issue,
    "Unexpected transition",
  );
  assert.equal(
    replayMachine(machine, bind, [{ ...history(0)[0], passed: false }], true)
      .issues[0].issue,
    "Unhandled failure",
  );
  assert.throws(
    () => replayMachine(machine, { events: [...rules, rules[0]] }, [], true),
    /Overlapping/,
  );
  assert.throws(
    () =>
      replayMachine(
        machine,
        { events: [{ ...rules[0], to: "gone" }] },
        [],
        true,
      ),
    /destination/,
  );
});
function sample() {
  const graph = fixture();
  const node = graph.nodes.find((n) => n.kind === "service");
  graph.diagrams = { [node.id]: { stateMachine: machine } };
  const workflow = {
    id: "def",
    name: "resume",
    version: 1,
    source_sha256: "a".repeat(64),
  };
  const mapping = {
    graph: graph.hash,
    product: graph.product.id,
    workflow,
    stateMachine: { owner: node.id, events: rules },
  };
  const events = ["workflow.started", "activity.failed", "workflow.failed"].map(
    (type, i) => ({
      id: "e" + i,
      sequence: i + 1,
      at: new Date(i * 1000).toISOString(),
      type,
      payload: { workflow },
      command_key: i === 1 ? "<img src=x>" : undefined,
    }),
  );
  const data = extract(
    {
      definition_id: "def",
      id: "run",
      status: "failed",
      last_event_sequence: 3,
    },
    events,
    mapping,
  );
  return { graph, node, data };
}
test("machine-only imports check the graph revision, workflow identity, cursor and owner", () => {
  const { graph, node, data } = sample();
  const check = () =>
    compare(
      { ref: graph.product.id, revision: graph.hash },
      { machine: true, node, value: machine },
      data,
    );
  assert.equal(check().issues[0].issue, "Unhandled failure");
  data.mapping.stateMachine.owner = "other";
  assert.throws(check, /selected state machine/);
  data.mapping.graph = "stale";
  assert.throws(check, /revision/);
  data.run.last++;
  assert.throws(check, /contiguous/);
  data.mapping.workflow.version++;
  assert.throws(check, /source or version/);
});
test("deep links select the authored owner and escape recorded commands", async (t) => {
  const { graph, node, data } = sample();
  const { q, w, mount, until } = viewer(
    t,
    graph,
    "#ref=" +
      graph.product.id +
      "&view=Map&diagram=states&sheet=" +
      node.id +
      "&run=run",
  );
  const fetch = w.fetch;
  w.fetch = async (url) =>
    url.endsWith("centurion-runs.json")
      ? { ok: true, json: async () => ({ runs: [data] }) }
      : fetch(url);
  t.after(mount());
  await until(() => q(".audit .routed"));
  assert.match(q(".audit-error").textContent, /Unhandled failure/);
  assert.equal(q(".audit img"), null);
  assert.match(q(".unreachable").textContent, /Escalated/);
  assert.match(q("#runlist").textContent, /Unhandled failure/);
  q(".audit-error").click();
  assert.match(q(".uml-step:focus").textContent, /New order/);
});
