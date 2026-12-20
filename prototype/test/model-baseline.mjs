import test from "node:test";
import assert from "node:assert/strict";
import { compareEdges } from "../model-baseline.js";
const edge = (event, runs, guard) => ({
  from: { id: "state" },
  edge: { event, to: "end", guard },
  runs,
});
test("model comparison separates changed guards and reordered transitions from coverage", () => {
  const old = {
    runs: 3,
    edges: [edge("check", 0), edge("cancel", 1), edge("join", 1, "all")],
  };
  const now = {
    runs: 3,
    edges: [edge("cancel", 0), edge("join", 1, "some"), edge("check", 2)],
  };
  assert.deepEqual(
    compareEdges(old, now).map((c) => c.change),
    ["Lost", "Added", "Gained", "Removed"],
  );
  assert.deepEqual(
    compareEdges(old, { ...now, runs: 0 }).map((c) => c.change),
    ["Added", "Removed"],
  );
});
