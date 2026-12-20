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

import { coverageDelta, transitionCoverage } from "../conformance.js";
function familySample() {
  const { graph, node, data } = sample();
  const value = example("reservation");
  const branches = ["catalog", "pricing"].map((item) => ({
    item,
    owner: "child",
    definitionId: "pin",
    events: example("reservation-events"),
  }));
  data.mapping.stateMachine.groups = [
    { key: "holds", parallel: true, branches },
  ];
  const stream = (events) =>
    events.map((e, i) => ({
      ...data.events[0],
      id: "e" + i,
      seq: i + 1,
      ...e,
    }));
  data.events = stream([
    {},
    { type: "children.requested", key: "holds", concurrency: 2, count: 2 },
    { type: "children.resolved", key: "holds", succeeded: 1, count: 2 },
    { type: "workflow.failed" },
  ]);
  data.run.last = 4;
  data.children = branches
    .map(({ item }, i) => {
      const status = i ? "failed" : "completed";
      return {
        id: item,
        parent: data.run.id,
        group: "holds",
        item,
        definitionId: "pin",
        status,
        last: 3,
        events: stream([
          {},
          { type: "activity." + status, key: "reserve" },
          { type: "workflow." + status },
        ]),
      };
    })
    .reverse();
  const g = {
    ref: graph.product.id,
    revision: graph.hash,
    byId: new Map([["child", { diagrams: { stateMachine: value } }]]),
  };
  const check = () => compare(g, { machine: true, node, value: machine }, data);
  return { check, data, value };
}
test("parallel streams replay independently, including a failed branch and a repaired model", () => {
  const { check, value, data } = familySample();
  const r = check();
  assert.deepEqual(r.problems, []);
  assert.deepEqual(
    r.branches.map((b) => [b.child.id, b.model.issues.map((i) => i.issue)]),
    [
      ["catalog", []],
      ["pricing", ["Unhandled failure"]],
    ],
  );
  value.steps[0].next.push({ event: "declined", to: "error" });
  assert.equal(check().branches[1].model.issues.length, 0);
  data.children[0].definitionId = "changed";
  assert.equal(check().problems[0].issue, "Child definition mismatch");
  assert.equal(check().branches.length, 1);
});
test("incomplete joins are excluded, live requests may wait for missing siblings", () => {
  const { check, data } = familySample();
  data.children.pop();
  const r = check();
  assert.deepEqual(
    r.problems.map((p) => p.issue),
    ["Inconsistent child join", "Missing child history"],
  );
  assert.equal(transitionCoverage(r, null, [["run", r]]).runs, 0);
  data.events.length = data.run.last = 2;
  data.run.status = "waiting_children";
  assert.deepEqual(check().problems, []);
  data.events[1].concurrency = 1;
  assert.equal(check().problems[0].issue, "Unexpected child request");
});
test("coverage separates branch paths, ignores live roots, duplicate IDs, unreachable and deviation edges", () => {
  const { check } = familySample();
  const r = check();
  const families = [
    ["a", r],
    ["a", r],
    ["b", r],
    ["live", { ...r, live: true }],
  ];
  const [catalog, pricing] = r.branches.map((b) =>
    transitionCoverage(b.model, b.path, families),
  );
  assert.equal(catalog.runs, 2);
  assert.equal(catalog.covered, 2);
  assert.equal(catalog.edges.length, 3);
  assert.equal(pricing.covered, 0);
  assert.equal(pricing.edges.length, 3);
  assert.deepEqual(
    catalog.edges.map((e) => e.hits),
    [2, 0, 2],
  );
});
test("nested groups resolve identical item names under the immediate parent", () => {
  const { data, check } = familySample();
  const group = data.mapping.stateMachine.groups[0];
  const nested = structuredClone(group);
  group.branches[0].groups = [nested];
  const catalog = data.children[1];
  catalog.events = [
    catalog.events[0],
    ...data.events.slice(1, 3),
    { ...catalog.events.at(-1), seq: 4, id: "end" },
  ];
  catalog.last = 4;
  data.children.push(
    ...data.children.map((c) => ({
      ...c,
      parent: catalog.id,
      id: "nested-" + c.id,
    })),
  );
  const r = check();
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.branches[2].path, [
    "holds",
    "catalog",
    "holds",
    "pricing",
  ]);
});

function cancelStream(stream, events) {
  stream.status = "cancelled";
  const last = events.at(-1);
  events.splice(
    -2,
    2,
    { ...events.at(-2), type: "workflow.cancel_requested" },
    { ...last, type: "workflow.cancelled" },
  );
}
test("parent cancellation allows an absent join and preserves a completed sibling", () => {
  const { data, check } = familySample();
  cancelStream(data.run, data.events);
  cancelStream(data.children[0], data.children[0].events);
  const result = check();
  assert.deepEqual(result.problems, []);
  assert.deepEqual(
    result.branches.map((b) => b.reason),
    ["Completed before cancellation", "Cancelled with parent"],
  );
  data.events[2].type = "workflow.running";
  assert.ok(
    check().problems.some((p) => p.issue === "Inconsistent child join"),
  );
});
test("fail-fast trigger and skipped count distinguish sibling interruption from other cancellations", () => {
  const { data, check, value } = familySample();
  const child = data.children[1];
  cancelStream(child, child.events);
  data.events[1].policy = "fail_fast";
  const join = data.events[2];
  Object.assign(join, { trigger: "pricing", skipped: 1, succeeded: 0 });
  value.steps[0].next.push({ event: "interrupt", to: "cancelled" });
  const rules = data.mapping.stateMachine.groups[0].branches[0].events;
  rules.push({
    type: "workflow.cancel_requested",
    outcome: "interrupt",
    event: "interrupt",
    to: "cancelled",
  });
  const b = check().branches[0];
  assert.equal(b.reason, "Interrupted after pricing failed");
  assert.equal(b.model.trail[0].rule.event, "interrupt");
  join.skipped = 0;
  assert.equal(check().problems[0].issue, "Ambiguous sibling interruption");
  join.trigger = "unknown";
  assert.equal(check().problems[0].issue, "Inconsistent failure trigger");
  child.events[1].type = "workflow.running";
  assert.ok(
    check().problems.some((p) => p.issue === "Missing cancellation request"),
  );
});
test("coverage deltas use declared edge identity even after sorting and ignore empty cohorts", () => {
  const { check } = familySample();
  const r = check();
  const [catalog, pricing] = r.branches.map((b) =>
    transitionCoverage(b.model, b.path, [["id", r]]),
  );
  pricing.edges.reverse();
  assert.deepEqual(
    coverageDelta(pricing, catalog).map((c) => [c.edge.event, c.change]),
    [
      ["reserved", "Gained"],
      ["confirm", "Gained"],
    ],
  );
  assert.deepEqual(
    coverageDelta(catalog, pricing).map((c) => c.change),
    ["Lost", "Lost"],
  );
  assert.equal(coverageDelta(catalog, { ...pricing, runs: 0 }), null);
});

import { productReport } from "../product-report.js";
test("product reporting splits revisions, deduplicates and counts incompatible evidence separately", () => {
  const { graph, node, data } = sample();
  const g = {
    ref: graph.product.id,
    revision: graph.hash,
    byId: new Map([[node.id, { ...node, diagrams: graph.diagrams[node.id] }]]),
  };
  const other = structuredClone(data);
  other.run.id = "next";
  other.run.workflow.version = other.mapping.workflow.version = 2;
  const stale = structuredClone(data);
  stale.run.id = "stale";
  stale.mapping.graph = "old";
  const report = productReport(g, [data, data, other, stale]);
  assert.equal(report.rows.length, 2);
  assert.equal(report.excluded, 1);
  assert.equal(report.rows[0].stats[0].runs, 1);
  assert.ok(report.rows[0].runs[0].issues > 0);
});
