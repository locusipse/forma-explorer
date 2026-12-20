import test from "node:test";
import assert from "node:assert/strict";
import { compare, extract } from "../observation.js";
import { viewer, fixture } from "./viewer.js";
function setup() {
  const graph = fixture(),
    feature = graph.nodes.find((v) => v.kind === "feature"),
    to = graph.nodes.find((v) => v.kind === "service").id;
  const sheet = {
    node: feature,
    value: {
      id: "invoice",
      title: "invoice",
      messages: ["first", "second"].flatMap((id) => [
        { id, from: feature.id, to, kind: "call", operation: "sleep" },
        {
          id: id + "-reply",
          from: to,
          to: feature.id,
          kind: "reply",
          replyTo: id,
        },
      ]),
    },
  };
  graph.diagrams = { [feature.id]: { sequences: [sheet.value] } };
  const g = { ref: graph.product.id, revision: graph.hash };
  const workflow = {
    id: "w",
    version: 1,
    name: "price",
    source_sha256: "a".repeat(64),
  };
  const mapping = {
    product: g.ref,
    graph: g.revision,
    feature: feature.id,
    scenario: "invoice",
    workflow,
    bindings: ["first", "second"].map((key) => ({
      type: "timer",
      key,
      call: key,
      durationMs: 1000,
    })),
  };
  const run = {
    id: "run-1",
    definition_id: "w",
    status: "completed",
    last_event_sequence: 6,
    input: "PRIVATE",
  };
  const history = [
    "workflow.started",
    "timer.scheduled",
    "timer.fired",
    "timer.scheduled",
    "timer.fired",
    "workflow.completed",
  ].map((type, i) => ({
    type,
    id: "e" + i,
    sequence: i + 1,
    at: new Date(1000 * i).toISOString(),
    command_key: i === 0 || i === 5 ? null : i < 3 ? "first" : "second",
    payload: {
      workflow,
      input: "PRIVATE",
      result: "PRIVATE",
      duration_ms: 1000,
    },
  }));
  return { g, sheet, graph, data: extract(run, history, mapping) };
}
test("complete history matches without carrying inputs or results", () => {
  const { g, sheet, data } = setup();
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|payload/);
  const result = compare(g, sheet, data);
  assert.equal(result.ok, true);
  assert.equal(result.matched, 4);
  assert.equal(result.observed[1].elapsed, 1000);
});
test("revision, source, mapping and incomplete evidence are checked", () => {
  for (const mutate of [
    (d) => (d.mapping.graph = "changed"),
    (d) => d.mapping.workflow.version++,
    (d) => (d.mapping.feature = "other"),
    (d) => d.events.pop(),
    (d) => (d.events[2].seq = 1),
    (d) => (d.events[3].id = d.events[1].id),
    (d) => d.mapping.bindings.push(d.mapping.bindings[0]),
  ]) {
    const { g, sheet, data } = setup();
    mutate(data);
    assert.throws(() => compare(g, sheet, data));
  }
});
test("changed duration, parallel schedules and unknown events do not count as a clean run", () => {
  const { g, sheet, data } = setup();
  data.events[1].durationMs = 999;
  assert.equal(compare(g, sheet, data).matched, 3);
  data.events[1].durationMs = 1000;
  Object.assign(data.events[2], {
    type: "timer.scheduled",
    key: "second",
    durationMs: 1000,
  });
  Object.assign(data.events[3], { type: "timer.fired", key: "first" });
  const parallel = compare(g, sheet, data);
  assert.equal(parallel.ok, false);
  assert.equal(parallel.matched, 2);
  data.events[3].type = "timer.cancelled";
  assert.equal(compare(g, sheet, data).other.length, 1);
});
test("activity outcomes correlate by activity ID and expose retries", () => {
  const { g, sheet, data } = setup();
  data.mapping.bindings[0].type = "activity";
  Object.assign(data.events[1], { type: "activity.scheduled", activity: "a" });
  Object.assign(data.events[2], { type: "activity.completed", activity: "a" });
  assert.ok(compare(g, sheet, data).ok);
  data.events[2].activity = "b";
  assert.equal(compare(g, sheet, data).other.length, 1);
  data.events[2].type = "activity.retry_scheduled";
  assert.equal(compare(g, sheet, data).ok, false);
});
test("file import, comparison, history and closing preserve the authored sequence", async (t) => {
  const { graph, data } = setup();
  const { q, mount, until, w, click } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence",
  );
  t.after(mount());
  await until(() => q("#runfile"));
  const input = q("#runfile");
  Object.defineProperty(input, "files", {
    value: [{ text: async () => JSON.stringify(data) }],
  });
  await input.onchange();
  await until(() => q(".matched"));
  assert.match(w.location.hash, /run=run-1/);
  assert.equal(q(".trace-events tbody").children.length, 6);
  click("clear-run");
  assert.ok(q(".sequence"));
  assert.equal(q(".trace-pair"), null);
  click("back");
  await until(() => q(".matched"));
});
