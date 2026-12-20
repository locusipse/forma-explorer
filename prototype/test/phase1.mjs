import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { backend } from "../backend.js";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const fixture = (name = "lending-desk") =>
  JSON.parse(read("../../testdata/" + name + ".graph-view.json"));
const bundle = read("../../dist/prototype.js");
function viewer(
  t,
  graph = fixture(),
  hash = "",
  respond = async (id) => ({
    id,
    text: id === graph.product.id ? "Product guide" : undefined,
    intent: "Detail " + id,
  }),
) {
  const dom = new JSDOM('<div id="host"></div>', {
    url: "https://localhost/prototype.html" + hash,
    runScripts: "dangerously",
  });
  const w = dom.window;
  t.after(() => w.close());
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  w.HTMLElement.prototype.scrollIntoView = () => {};
  for (const [key, value] of [
    ["clientWidth", 1280],
    ["clientHeight", 800],
  ])
    Object.defineProperty(w.HTMLElement.prototype, key, { get: () => value });
  const calls = [];
  w.fetch = async (path) => {
    const id = new URL(path).searchParams.get("ref");
    calls.push(id);
    return {
      ok: true,
      json: async () =>
        w.JSON.parse(JSON.stringify(id ? await respond(id) : graph)),
    };
  };
  const script = w.document.createElement("script");
  script.textContent = bundle;
  w.document.body.append(script);
  const host = w.document.getElementById("host");
  const mount = () => w.FormaViewer.mountApp(host, { standalone: true });
  const q = (sel) => host.shadowRoot.querySelector(sel);
  const button = (a) => q('[data-act="' + a + '"]');
  const click = (a) => {
    assert.ok(button(a), a);
    button(a).click();
  };
  async function until(fn) {
    for (let i = 0; i < 100; i++) {
      if (fn()) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail(String(fn));
  }
  return { mount, q, w, click, calls, until, button };
}
for (const name of ["lending-desk", "game-engine"])
  test(
    name + " overview requests only the graph and product, then caches details",
    async (t) => {
      const g = fixture(name),
        { mount, q, calls, until, click } = viewer(t, g);
      const close = mount();
      await until(() => q("#intent")?.textContent === "Product guide");
      assert.deepEqual(calls, [null, g.product.id]);
      assert.equal(q("#inspect").hidden, true);
      assert.equal(q(".home-grid").querySelectorAll("section").length, 4);
      click("focus:0");
      await until(() => q("#body"));
      assert.equal(calls.at(-1), g.nodes[0].id);
      click("view:Overview");
      click("focus:0");
      await until(() => q("#body"));
      assert.equal(calls.length, 3);
      close();
    },
  );
test("deep links reveal nested matches, Back and remount restore panels and tab", async (t) => {
  const g = fixture(),
    idx = g.nodes.findIndex((n) => n.name.endsWith(".ranking"));
  const { q, click, mount, until, w, button } = viewer(
    t,
    g,
    "#ref=" + g.product.id + "&view=Neighbors&sel=" + g.nodes[idx].id,
  );
  let close = mount();
  await until(() => q("#body"));
  assert.ok(button("focus:" + idx));
  assert.match(q(".crumb").textContent, /catalog.*search.*ranking/);
  click("tab:JSON");
  click("left");
  click("view:Overview");
  click("back");
  await until(() => q("#body article"));
  assert.match(w.location.hash, /tab=JSON/);
  assert.equal(q("#nav").hidden, true);
  close();
  w.history.replaceState(null, "", "/prototype.html");
  close = mount();
  await until(() => q("#body article"));
  assert.equal(q("#nav").hidden, true);
  assert.ok(button("focus:" + idx));
  assert.match(q("#body article").textContent, /Detail/);
  close();
});
test("switching quickly never replaces the new inspector with an old response", async (t) => {
  let release;
  const g = fixture(),
    { mount, q, click, until } = viewer(t, g, "", async (id) => {
      if (id === g.nodes[0].id) await new Promise((r) => (release = r));
      return { id, intent: id };
    });
  const close = mount();
  await until(() => q(".home"));
  click("focus:0");
  click("focus:1");
  await until(() => q("#body"));
  release();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(q(".intent").textContent, g.nodes[1].id);
  close();
});
test("obsolete selections and featureless projects stay navigable", async (t) => {
  const g = fixture();
  g.nodes = [];
  g.edges = [];
  const { mount, q, until, button } = viewer(
    t,
    g,
    "#ref=" + g.product.id + "&view=Thread&sel=gone",
  );
  const close = mount();
  await until(() => q(".notice"));
  assert.equal(button("view:Thread"), null);
  assert.equal(button("view:Network"), null);
  close();
});
test("evaluation-only changes are returned without refetching details and structural edits invalidate the cache", async (t) => {
  const g = fixture();
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url) => ({
    ok: true,
    json: async () =>
      url.endsWith("graph") ? structuredClone(g) : { value: ++reads },
  }));
  const api = backend("https://example.test/");
  const [previous] = (await api.load()).data;
  await Promise.all([api.detail("a"), api.detail("a")]);
  assert.equal(reads, 1);
  assert.equal(await api.load(previous), undefined);
  g.nodes[0].evals.status = "fail";
  assert.equal((await api.load(previous)).nodes[0].evals.status, "fail");
  g.hash += "2";
  await api.load(previous);
  await api.detail("a");
  assert.equal(reads, 2);
});

test("search by short ID reveals a nested branch and Back restores zoom", async (t) => {
  const g = fixture(),
    idx = g.nodes.findIndex((n) => n.name.endsWith(".ranking"));
  const { mount, q, click, until, w, button } = viewer(t, g);
  const close = mount();
  await until(() => q(".home"));
  q("#modal").showModal = function () {
    this.open = true;
  };
  q("#modal").close = function () {
    this.open = false;
  };
  click("search");
  const input = q("#query");
  input.value = g.nodes[idx].short;
  input.dispatchEvent(new w.Event("input"));
  assert.equal(q("#hits").children.length, 1);
  click("jump:0," + idx);
  await until(() => q("#body"));
  assert.ok(button("focus:" + idx));
  const initial = q("#pct").textContent;
  click("minus");
  const zoom = q("#pct").textContent;
  assert.notEqual(initial, zoom);
  click("view:Overview");
  click("back");
  await until(() => q("#pct"));
  assert.equal(q("#pct").textContent, zoom);
  click("next");
  await until(() => q(".home"));
  close();
});
test("failed inspectors retry without refetching the graph", async (t) => {
  const g = fixture();
  let failed = false;
  const { mount, q, click, until, calls, button } = viewer(
    t,
    g,
    "",
    async (id) => {
      if (id === g.nodes[0].id && !failed) {
        failed = true;
        throw Error("disconnected");
      }
      return { id, intent: "Recovered" };
    },
  );
  const close = mount();
  await until(() => q(".home"));
  click("focus:0");
  await until(() => button("retry-detail"));
  click("retry-detail");
  await until(() => q(".intent"));
  assert.equal(q(".intent").textContent, "Recovered");
  assert.equal(calls.filter((x) => !x).length, 1);
  close();
});
