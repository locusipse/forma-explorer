import { diagram, choices } from "../projections.js";
import { hierarchy } from "@locusipse/ui-framework";
import { isRecord } from "../routes.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { viewer, fixture } from "./viewer.js";
import { dependencyPath, lanes, threadGroups } from "../analysis.js";
import { createModel } from "../model.js";
const answers = JSON.parse(
  readFileSync(
    new URL("../../testdata/lending-desk.queries.json", import.meta.url),
  ),
);
function setup(t, override) {
  const g = fixture(),
    nodes = g.nodes;
  const idx = (name) => nodes.findIndex((n) => n.name === name);
  const calls = [];
  const ui = viewer(t, g, "", async (id, query) => {
    const name = nodes.find((n) => n.id === id)?.name;
    const key = "/api/query/" + query + "?ref=" + name;
    calls.push(key);
    if (query === "node") return { id, intent: name };
    return override?.(query, id) ?? answers[key];
  });
  const close = ui.mount();
  t.after(close);
  return { ...ui, g, idx, calls };
}
test("select a system, open its scope, see boundary dependencies and return up", async (t) => {
  const { q, click, until, idx, w } = setup(t);
  await until(() => q(".home"));
  click("view:Map");
  await until(() => q(".lane-title"));
  assert.equal(q("#inspect").hidden, true);
  q('[data-id="' + idx("lending") + '"]').click();
  await until(() => q("#body"));
  assert.match(w.location.hash, /view=Map/);
  click("drill:" + idx("lending"));
  await until(() => q(".world")?.textContent.includes("Requires"));
  assert.match(q(".world").textContent, /loans/);
  assert.match(q(".world").textContent, /mailer/);
  assert.doesNotMatch(q(".world").textContent, /ranking/);
  click("drill:-1");
  await until(() => q(".world")?.textContent.includes("Systems"));
  assert.doesNotMatch(q(".world").textContent, /loans/);
});
test("impact traces a feature to the selected component, then Back restores the result", async (t) => {
  const { click, q, until, idx, calls } = setup(t);
  await until(() => q(".home"));
  click("focus:" + idx("lending.loans"));
  await until(() => q("#body"));
  click("tab:Impact");
  await until(() => q("#body")?.textContent.includes("Affected features"));
  assert.match(q("#body").textContent, /Affected features · 2/i);
  click("trace:" + idx("lending.borrow-a-book"));
  await until(() => q("#path")?.children.length);
  assert.match(q("#path").textContent, /borrow-a-book.*loans/);
  assert.equal(
    q("#scope select").selectedOptions[0].textContent,
    "lending.borrow-a-book",
  );
  assert.match(q(".world").textContent, /Systems/);
  assert.match(q(".world").textContent, /Components/);
  click("back");
  await until(() => q("#body")?.textContent.includes("Affected features"));
  assert.equal(calls.filter((x) => x.includes("dependents")).length, 1);
});
test("late thread response cannot replace overview", async (t) => {
  let release;
  const { q, click, until } = setup(t, (query) =>
    query === "thread"
      ? new Promise((resolve) => (release = resolve))
      : undefined,
  );
  await until(() => q(".home"));
  click("view:Thread");
  await until(() => release);
  click("view:Overview");
  release(answers["/api/query/thread?ref=lending.borrow-a-book"]);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(q(".home"));
  assert.equal(q(".world"), null);
});
test("thread membership, ownership, wrapped lanes and shortest cycle-safe paths", () => {
  const g = fixture();
  g.title = g.product.name;
  const { ingest } = createModel();
  ingest([g]);
  const f = g.features[0],
    a = answers["/api/query/thread?ref=lending.borrow-a-book"];
  const { groups, ids } = threadGroups(g, f, a);
  const graph = lanes(g, groups, 320);
  assert.equal(graph.nodes.length, 6);
  assert.equal(new Set(graph.nodes.map((n) => n.y)).size, 6);
  const target = g.byId.get(a.components.at(-1).id);
  g.from.get(a.components[0].id).push({ kind: "requires", to: f.id });
  assert.deepEqual(
    dependencyPath(g, f, target, ids).map((v) => v.name),
    [
      "lending.borrow-a-book",
      "lending.loans",
      "catalog.search",
      "catalog.model",
    ],
  );
  ids.delete(a.components[1].id);
  assert.deepEqual(dependencyPath(g, f, target, ids), []);
});
test("empty and failed impact answers are distinct and retryable", async (t) => {
  let fail = true;
  const { click, until, q, button } = setup(t, (query, id) => {
    if (query === "dependents") {
      if (fail) {
        fail = false;
        throw Error("offline");
      }
      return { component: { id }, features: [] };
    }
  });
  await until(() => q(".home"));
  click("focus:0");
  await until(() => q("#body"));
  click("tab:Impact");
  await until(() => button("retry-detail"));
  click("retry-detail");
  await until(() => q("#body")?.textContent.includes("No dependent features"));
});

test("all fixture diagrams, threads and networks avoid shared segments and unrelated cards", async () => {
  const { layoutNetwork } = await import("../backend.js");
  for (const name of ["lending-desk", "game-engine"]) {
    const g = fixture(name);
    g.title = name;
    const m = createModel();
    m.ingest([g]);
    g.tree = hierarchy(
      g.nodes.filter((v) => !isRecord(v) && v.kind !== "feature"),
    );
    for (const { id } of choices(g).slice(1)) {
      const { groups, edges } = diagram(g, id);
      for (const width of [320, 375, 730, 1120])
        check(lanes(g, groups, width, edges));
    }
    await layoutNetwork(g);
    check(m.project(g, { view: "Network" }));
    const queries = JSON.parse(
      readFileSync(
        new URL("../../testdata/" + name + ".queries.json", import.meta.url),
      ),
    );
    for (const [key, answer] of Object.entries(queries)) {
      if (!key.startsWith("/api/query/thread?")) continue;
      const { groups } = threadGroups(g, g.byId.get(answer.feature.id), answer);
      for (const width of [320, 375, 730, 1120]) check(lanes(g, groups, width));
    }
  }
  function check(graph) {
    const seen = [];
    for (const { points } of graph.edges)
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i],
          axis = Math.abs(a.x - b.x) < 1e-6 ? "x" : "y",
          other = axis === "x" ? "y" : "x",
          at = a[axis],
          lo = Math.min(a[other], b[other]),
          hi = Math.max(a[other], b[other]);
        if (hi - lo < 1e-6) continue;
        assert.ok(Math.abs(a[axis] - b[axis]) < 1e-6);
        for (const s of seen)
          if (s.axis === axis && Math.abs(s.at - at) < 1e-6)
            assert.ok(
              Math.min(s.hi, hi) - Math.max(s.lo, lo) < 1e-6,
              "shared segment",
            );
        for (const v of graph.nodes)
          if (at > v[axis] && at < v[axis] + (axis === "x" ? 226 : 78))
            assert.ok(
              lo >= v[other] + (axis === "x" ? 78 : 226) || hi <= v[other],
              v.name,
            );
        seen.push({ axis, at, lo, hi });
      }
  }
});
