import test from "node:test";
import assert from "node:assert/strict";
import { drift } from "../drift.js";
test("drift uses node identity, ignores health, preserves removed targets and compares contracts", () => {
  const graph = {
    product: { id: "p" },
    nodes: [
      { id: "a", name: "old" },
      { id: "b", name: "gone", kind: "outside" },
    ],
    edges: [
      { from: "a", to: "b", kind: "requires", uses: [{ name: "reserve" }] },
    ],
  };
  const g = {
    ref: "p",
    nodes: [{ id: "a", name: "new", evals: { status: "fail" } }],
    edges: [],
    byId: new Map(),
  };
  assert.deepEqual(
    drift(g, graph).map((c) => c.title),
    [
      "Renamed from old",
      "Removed outside",
      "Removed · requires → gone · reserve",
    ],
  );
  assert.throws(() => drift({ ...g, ref: "other" }, graph));
  g.nodes = graph.nodes.map((n) => ({ ...n, evals: { status: "pass" } }));
  g.edges = graph.edges;
  assert.deepEqual(drift(g, graph), []);
});
