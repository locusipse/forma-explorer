import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, extract } from "../observation.js";
import { fixture, viewer } from "./viewer.js";

function example(name) {
  return JSON.parse(
    readFileSync(
      new URL("../examples/combined/" + name, import.meta.url),
      "utf8",
    ),
  );
}
function combined(retry = false) {
  const mapping = example("mapping.json");
  const graph = fixture();
  const node = graph.nodes.find((n) => n.kind === "feature");
  const receiver = graph.nodes.find((n) => n.kind === "service");
  const value = example("graph/" + mapping.feature + "/node.json").sequences[0];
  if (retry) {
    const cases = value.messages[0].loop.messages[0].choice.cases;
    const rules = mapping.bindings[0].bindings[0].cases;
    const calls = [
      cases[0].messages[0],
      cases[1].messages[0].fanOut.messages[2],
    ];
    const bindings = [rules[0].bindings[0], rules[1].bindings[0].bindings[1]];
    calls.forEach((call, i) => {
      call.retry = { maxAttempts: 2, recovery: "backup" };
      Object.assign(bindings[i], { type: "activity", recoveryKey: "backup" });
    });
  }
  // Use the example's actual message structure with the viewer fixture's actors.
  function actors(messages) {
    for (const m of messages) {
      if (m.loop) actors(m.loop.messages);
      else if (m.choice) for (const c of m.choice.cases) actors(c.messages);
      else if (m.fanOut) actors(m.fanOut.messages);
      else
        [m.from, m.to] =
          m.kind === "call" ? [node.id, receiver.id] : [receiver.id, node.id];
    }
  }
  actors(value.messages);
  graph.diagrams = { [node.id]: { sequences: [value] } };
  Object.assign(mapping, {
    feature: node.id,
    product: graph.product.id,
    graph: graph.hash,
  });
  const workflow = { ...mapping.workflow, id: "wf" };
  function history() {
    const events = [];
    function add(type, key, payload = {}) {
      events.push({
        id: "event" + events.length,
        sequence: events.length + 1,
        type,
        at: new Date(events.length * 1000).toISOString(),
        command_key: key,
        payload,
      });
    }
    function recover(key, backup) {
      const prefix = key.slice(0, key.lastIndexOf("/") + 1);
      function emit(action, id, attempt) {
        add("activity." + action, id === "primary" ? key : prefix + "backup", {
          attempt_id: attempt,
        });
        events.at(-1).activity_id = id;
      }
      emit("scheduled", "primary");
      emit("retry_scheduled", "primary", "first");
      emit(backup ? "failed" : "completed", "primary", "second");
      if (backup) {
        emit("scheduled", "fallback");
        emit("completed", "fallback", "third");
      }
    }
    function timer(key, duration_ms) {
      add("timer.scheduled", key, { duration_ms });
      add("timer.fired", key);
    }
    function finish(id) {
      add("workflow.completed");
      return {
        run: {
          id,
          status: "completed",
          last_event_sequence: events.length,
          definition_id: "wf",
        },
        history: events,
      };
    }
    return { add, timer, finish, recover };
  }
  const root = history(),
    children = [];
  root.add("workflow.started", null, { workflow });
  for (const i of [1, 2, 3]) {
    const prefix = "lines/" + i + "/";
    if (i === 2 && retry) root.recover(prefix + "route/direct/approve", true);
    else if (i === 2) root.timer(prefix + "route/direct/approve", 1000);
    else {
      const group = prefix + "route/verify/checks";
      root.add("children.requested", group, { item_count: 2, concurrency: 2 });
      for (const item of ["pricing", "catalog"]) {
        const child = history();
        child.add("workflow.started", null, {
          parent_run_id: "parent",
          item_key: item,
          command_key: group,
        });
        if (retry && item === "pricing") child.recover(item, i === 3);
        else child.timer(item, item === "pricing" ? 3600 : 1600);
        children.unshift(child.finish(item + i));
      }
      root.add("children.resolved", group, { total: 2, succeeded: 2 });
    }
    root.timer(prefix + "record", 700);
  }
  root.timer("finalize", 1500);
  const { run, history: events } = root.finish("parent");
  const data = extract(run, events, mapping, children);
  return {
    graph,
    data,
    result: () =>
      compare(
        { ref: graph.product.id, revision: graph.hash },
        { node, value },
        data,
      ),
  };
}
test("reused fan-out items resolve within the selected case and iteration", () => {
  const { result, data } = combined();
  assert.ok(result().ok);
  const pricing = data.children.find((c) => c.id === "pricing3");
  pricing.status = "failed";
  pricing.events.at(-1).type = "workflow.failed";
  const r = result();
  assert.equal(r.ok, false);
  const iterations = r.steps[0].path.iterations;
  assert.deepEqual(
    iterations.map((i) => i.ok),
    [true, true, false],
  );
  const checks = (i) =>
    iterations[i].steps[0].path.paths[1].result.steps[0].nested.branches;
  assert.equal(checks(0)[1].child.id, "pricing1");
  assert.equal(checks(2)[1].child.id, "pricing3");
  assert.ok(checks(2)[0].ok);
  assert.equal(checks(2)[1].ok, false);
});
test("unselected groups, incomplete joins and premature continuations cannot match", () => {
  for (const change of [
    (d) => (d.children[0].group = "lines/2/route/verify/checks"),
    (d) => d.children.pop(),
    (d) => (d.events[2].succeeded = 1),
    (d) => {
      const [a, b] = d.events.slice(2, 4);
      d.events[2] = { ...b, seq: 3 };
      d.events[3] = { ...a, seq: 4 };
    },
  ]) {
    const { data, result } = combined();
    change(data);
    assert.equal(result().ok, false);
  }
});
test("iteration summaries identify each route and link to the correct child history", async (t) => {
  const { data, graph } = combined();
  const { q, mount, until, w } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence&run=parent",
  );
  const fetch = w.fetch;
  w.fetch = async (url) =>
    url.endsWith("centurion-runs.json")
      ? { ok: true, json: async () => ({ runs: [data] }) }
      : fetch(url);
  t.after(mount());
  await until(() => q(".iteration-list"));
  const rows = [...q(".iteration-list").querySelectorAll(":scope > details")];
  assert.equal(rows.length, 3);
  assert.match(rows[0].querySelector("summary").textContent, /verify.*pricing/);
  assert.match(rows[1].querySelector("summary").textContent, /direct/);
  assert.equal(rows[1].querySelector(".child-history"), null);
  rows[2].open = true;
  rows[2].querySelector('[data-child="pricing3"]').click();
  assert.equal(q(".trace-events[open]").dataset.run, "pricing3");
});
test("fallback belongs to its selected route and parallel child, even when keys repeat", () => {
  const { data, result } = combined(true);
  const r = result();
  assert.ok(r.ok);
  const iterations = r.steps[0].path.iterations;
  const selected = (i) =>
    iterations[i].steps[0].path.paths.find((p) => p.taken).result.steps[0];
  assert.equal(
    selected(0).nested.branches[1].policies[0].status,
    "Retry succeeded",
  );
  assert.equal(selected(1).status, "Recovered");
  assert.equal(selected(2).nested.branches[1].policies[0].status, "Recovered");
  data.events.find((e) => e.key?.endsWith("/backup")).key =
    "lines/1/route/direct/backup";
  assert.equal(result().ok, false);
});

test("activity and state projections preserve the run across child streams and navigation", async (t) => {
  const { data, graph } = combined(true);
  const { q, mount, until, w } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=activity&run=parent",
  );
  const fetch = w.fetch;
  w.fetch = async (url) =>
    url.endsWith("centurion-runs.json")
      ? { ok: true, json: async () => ({ runs: [data] }) }
      : fetch(url);
  t.after(mount());
  await until(() => q(".activity-path"));
  assert.equal(q(".flow-loop").querySelectorAll("details").length, 3);
  assert.equal(q(".activity-path").querySelectorAll(".flow-fork").length, 2);
  assert.match(q(".flow-loop summary").textContent, /Retry succeeded/);
  assert.match(q(".activity-path").textContent, /Recovered/);
  q('[data-child="pricing3"]').click();
  assert.equal(q(".trace-events[open]").dataset.run, "pricing3");
  const change = (sel, value) => {
    const el = q(sel);
    el.value = value;
    el.dispatchEvent(new w.Event("change"));
  };
  change("#diagram select", "states");
  await until(() => q(".state-stage .routed"));
  assert.match(w.location.hash, /run=parent/);
  assert.match(q(".state-stage").textContent, /Running fallback/);
  change(".state-picker", "pricing1");
  await until(() => q(".routed"));
  assert.match(q(".state-stage").textContent, /Retry pending/);
  assert.doesNotMatch(q(".state-stage").textContent, /Running fallback/);
  change(".state-picker", "pricing3");
  await until(() => q(".routed"));
  assert.match(q(".state-stage").textContent, /Running fallback/);
  change("#diagram select", "sequence");
  await until(() => q(".mixed"));
  assert.match(w.location.hash, /run=parent/);
});
