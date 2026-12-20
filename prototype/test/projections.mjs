import test from "node:test";
import assert from "node:assert/strict";
import { hierarchy } from "@locusipse/ui-framework";
import { createModel } from "../model.js";
import { diagram, choices } from "../projections.js";
import { isRecord } from "../routes.js";
import { viewer, fixture } from "./viewer.js";
function model() {
  const g = fixture();
  createModel().ingest([g]);
  g.tree = hierarchy(
    g.nodes.filter((v) => v.kind !== "feature" && !isRecord(v)),
  );
  return g;
}
test("collapsed requirements keep the underlying edges and remove internal links", () => {
  const g = model(),
    context = diagram(g, "context");
  const catalog = g.byName.get("catalog"),
    lending = g.byName.get("lending");
  const edge = context.edges.find(
    (e) => e.from === lending.id && e.to === catalog.id,
  );
  assert.deepEqual(
    edge.sources.map((e) => g.byId.get(e.from).name),
    ["lending", "lending.loans"],
  );
  assert.equal(context.edges.length, 2);
  assert.ok(context.edges.every((e) => e.from !== e.to));
  const nested = g.byName.get("catalog.search.ranking");
  assert.equal(context.owner.get(nested.id), catalog);
  assert.equal(
    diagram(g, "subsystems").owner.get(nested.id).name,
    "catalog.search",
  );
  assert.equal(diagram(g, "components").owner.get(nested.id), nested);
});
test("feature layers use shortest distance, handle cycles and disappear without features", () => {
  const g = model(),
    loans = g.byName.get("lending.loans"),
    search = g.byName.get("catalog.search");
  const cycle = { from: search.id, to: loans.id, kind: "requires" };
  g.from.get(search.id).push(cycle);
  g.edges.push(cycle);
  const view = diagram(g, "dependencies");
  assert.deepEqual(view.groups[1][1], [loans]);
  assert.deepEqual(view.groups[2][1], [search]);
  assert.ok(view.edges.includes(cycle));
  assert.equal(view.owner.size, 5);
  g.features = [];
  assert.ok(!choices(g).some((d) => d.id === "dependencies"));
});
test("switching diagrams keeps selection, inspector and deep link without loading every node", async (t) => {
  const g = fixture(),
    selected = g.nodes.find((v) => v.name === "catalog.search.ranking");
  const ui = viewer(
    t,
    g,
    "#ref=" +
      g.product.id +
      "&view=Map&diagram=components&tab=JSON&sel=" +
      selected.id,
  );
  t.after(ui.mount());
  const { q, until, w, calls, click } = ui;
  await until(() => q(".reader"));
  const select = q("#diagram select");
  select.value = "context";
  select.dispatchEvent(new w.Event("change"));
  await until(() => q("#representation")?.textContent === "Shown in catalog");
  assert.match(w.location.hash, /diagram=context/);
  assert.match(w.location.hash, /tab=JSON/);
  assert.ok(w.location.hash.includes(selected.id));
  assert.deepEqual(calls, [null, selected.id]);
  click("back");
  await until(() => q("#diagram select")?.value === "components");
  assert.ok(q(".reader"));
});

test("C4 keeps independently runnable nodes and rolls libraries into their system", () => {
  const g = model(),
    view = diagram(g, "containers");
  const names = view.groups.flatMap(([, vs]) => vs.map((v) => v.name));
  assert.deepEqual(names, [
    "catalog",
    "lending",
    "lending.loans",
    "lending.desk",
    "mailer",
  ]);
  assert.equal(
    view.owner.get(g.byName.get("catalog.model").id).name,
    "catalog",
  );
  assert.ok(
    view.edges.some(
      (e) =>
        e.from === g.byName.get("lending.loans").id &&
        e.to === g.byName.get("catalog").id,
    ),
  );
  const uml = diagram(g, "uml");
  assert.equal(uml.edges.length, 5);
  assert.ok(
    uml.groups
      .flatMap(([, vs]) => vs)
      .some((n) => n.kindLabel === "«component»"),
  );
  assert.equal(g.byName.get("lending.loans").kindLabel, undefined);
});
test("inputs travel to providers, outputs return, and access-only flows follow declared modes", () => {
  const g = model(),
    from = g.byName.get("lending.loans").id,
    to = g.byName.get("catalog.search").id;
  g.edges = [
    {
      from,
      to,
      kind: "requires",
      uses: [
        { name: "find-book" },
        { name: "title", access: "read" },
        { name: "record", access: "write" },
        { name: "unknown" },
      ],
    },
  ];
  assert.equal(diagram(g, "flow").edges.length, 2);
  g.contracts = new Map([
    [
      from,
      [
        {
          provider: to,
          exposes: [
            { name: "find-book", takes: ["text"], gives: ["list-of Book"] },
            { name: "unused", takes: ["unused"] },
          ],
        },
      ],
    ],
  ]);
  const { edges } = diagram(g, "flow");
  assert.equal(edges.length, 2);
  assert.deepEqual(edges.find((e) => e.from === from).terms, [
    "find-book · input · text",
    "record · write",
  ]);
  assert.deepEqual(edges.find((e) => e.from === to).terms, [
    "find-book · output · list-of Book",
    "title · read",
  ]);
});
test("data flow retries an incomplete request and caches only contract definitions", async (t) => {
  const g = fixture();
  let failure = true;
  const start = "#ref=" + g.product.id + "&view=Map&diagram=flow";
  const ui = viewer(t, g, start, async (id) => {
    if (failure) {
      failure = false;
      throw Error("offline");
    }
    return { node: { id }, evals: [] };
  });
  t.after(ui.mount());
  await ui.until(() => ui.button("retry"));
  ui.click("retry");
  await ui.until(() =>
    ui.q("#content").textContent.includes("No declared data flows"),
  );
  const count = ui.calls.length;
  for (const id of ["context", "flow"]) {
    const select = ui.q("#diagram select");
    select.value = id;
    select.dispatchEvent(new ui.w.Event("change"));
  }
  assert.equal(ui.calls.length, count);
  assert.match(ui.q("#content").textContent, /No declared data flows/);
});
test("switching views stops queued contract lookups and ignores late responses", async (t) => {
  const g = fixture("game-engine"),
    pending = [];
  const ui = viewer(
    t,
    g,
    "#ref=" + g.product.id + "&view=Map&diagram=flow",
    async (id) =>
      new Promise((resolve) =>
        pending.push(() => resolve({ node: { id }, evals: [] })),
      ),
  );
  t.after(ui.mount());
  await ui.until(() => pending.length === 4);
  const select = ui.q("#diagram select");
  select.value = "uml";
  select.dispatchEvent(new ui.w.Event("change"));
  pending.forEach((done) => done());
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(ui.q(".surface.uml"));
  assert.equal(pending.length, 4);
});
