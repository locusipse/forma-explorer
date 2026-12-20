import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, extract } from "../observation.js";
import { rollback } from "../rollback.js";

const example = (path) =>
  JSON.parse(
    readFileSync(new URL("../examples/rollback/" + path, import.meta.url)),
  );
function scenario(mode = "late", change = () => {}) {
  const mapping = example("mapping.json");
  const sheet = {
    node: { id: mapping.feature },
    value: example("graph/" + mapping.feature + "/node.json").sequences[0],
  };
  const workflow = { ...mapping.workflow, id: "workflow" };
  function history(id, failed, start) {
    const events = [];
    function add(type, command_key, payload = {}, activity_id) {
      events.push({ type, command_key, payload, activity_id });
    }
    function activity(key, fail = false) {
      const activity = id + events.length;
      add("activity.scheduled", key, {}, activity);
      add(
        fail ? "activity.failed" : "activity.completed",
        key,
        { attempt_id: "try" + activity },
        activity,
      );
    }
    add("workflow.started", null, start);
    function finish() {
      add(failed ? "workflow.failed" : "workflow.completed");
      if (id === "root") change(events);
      const history = events.map((e, i) => ({
        ...e,
        id: id + i,
        sequence: i + 1,
        at: new Date(i * 100).toISOString(),
      }));
      return {
        history,
        run: {
          id,
          definition_id: "workflow",
          status: failed ? "failed" : "completed",
          last_event_sequence: events.length,
        },
      };
    }
    return { add, activity, finish };
  }
  const root = history("root", mode !== "normal", { workflow });
  root.activity("order");
  root.add("children.requested", "holds", { item_count: 2, concurrency: 2 });
  const children = ["pricing", "catalog"].map((item) => {
    const failed = mode === "partial" && item === "pricing";
    const child = history(item, failed, {
      parent_run_id: "root",
      command_key: "holds",
      item_key: item,
    });
    child.activity("reserve", failed);
    return child.finish();
  });
  root.add("children.resolved", "holds", {
    total: 2,
    succeeded: mode === "partial" ? 1 : 2,
  });
  if (mode !== "partial") root.activity("commit", mode !== "normal");
  if (mode !== "normal") {
    if (mode !== "partial")
      root.activity("rollback/holds/pricing/reserve/release", mode === "stuck");
    root.activity("rollback/holds/catalog/reserve/release");
    root.activity("rollback/order/release");
  }
  const { run, history: events } = root.finish();
  const data = extract(run, events, mapping, children);
  return compare(
    { ref: mapping.product, revision: mapping.graph },
    sheet,
    data,
  );
}
test("reverse authored order, skipping failed siblings and retaining the root failure", () => {
  assert.equal(scenario("normal").rollback, undefined);
  const result = scenario("late");
  assert.equal(result.ok, false);
  assert.equal(result.rollback.status, "Rollback complete");
  assert.deepEqual(
    result.rollback.plan.map((s) => s.path),
    ["holds/pricing/reserve", "holds/catalog/reserve", "order"],
  );
  assert.deepEqual(
    scenario("partial").rollback.plan.map((s) => s.path),
    ["holds/catalog/reserve", "order"],
  );
  const stuck = scenario("stuck").rollback;
  assert.equal(stuck.status, "Cleanup failed");
  assert.deepEqual(
    stuck.plan.map((s) => s.ok),
    [false, true, true],
  );
});
test("require a failure and serial, complete, uniquely identified cleanup", () => {
  const outcomes = (change) => scenario("late", change).rollback.status;
  assert.equal(
    outcomes((e) => e.splice(-3, 2)),
    "Rollback incomplete",
  );
  assert.equal(
    outcomes((e) => (e.at(-2).payload.result = { passed: false })),
    "Cleanup failed",
  );
  for (const change of [
    (e) => e.splice(-3, 0, ...e.splice(-7, 2)),
    (e) => e.splice(-1, 0, ...e.slice(-3, -1)),
    (e) => (e.at(-2).activity_id = "other"),
    (e) => (e.at(-2).payload.attempt_id = e.at(-4).payload.attempt_id),
    (e) => (e.at(-8).type = "activity.completed"),
    (e) => (e.at(-3).command_key = "rollback/unselected/release"),
  ])
    assert.equal(outcomes(change), "Review rollback", String(change));
});
test("register earlier steps inside a failed child and unwind repeated selected paths", () => {
  const leaf = (key) => ({
    ok: true,
    pair: [{ compensate: "undo" }],
    local: [{ key }],
  });
  const ordered = {
    steps: [leaf("first"), { ok: false, local: [{ type: "activity.failed" }] }],
  };
  const group = {
    settled: true,
    branches: [
      { ordered, child: { group: "jobs", item: "a", status: "failed" } },
    ],
  };
  const iterations = [1, 2].map((i) => ({
    steps: [
      {
        path: {
          paths: [
            {
              taken: true,
              result: { steps: [leaf("lines/" + i + "/case/book")] },
            },
            { taken: false, result: { steps: [leaf("skip")] } },
          ],
        },
      },
    ],
  }));
  const r = rollback(
    { steps: [{ path: { iterations } }, { nested: group, local: [{}] }] },
    [{ type: "children.resolved", key: "jobs", count: 2, succeeded: 1 }],
    [],
    { status: "failed" },
    false,
  );
  assert.deepEqual(
    r.plan.map((s) => s.path),
    ["jobs/a/first", "lines/2/case/book", "lines/1/case/book"],
  );
});
