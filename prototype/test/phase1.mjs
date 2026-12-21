import test from "node:test";
import assert from "node:assert/strict";
import { viewer, fixture } from "./viewer.js";
import { backend } from "../backend.js";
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
      new URL(url).pathname.endsWith("/graph")
        ? structuredClone(g)
        : { value: ++reads },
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

test("hidden pages pause reads, resume once and preserve navigation", async (t) => {
  const { mount, q, calls, w, until, click } = viewer(t);
  const close = mount();
  await until(() => q("#intent")?.textContent === "Product guide");
  click("focus:0");
  await until(() => q("#body"));
  const selected = w.location.hash;
  const visible = (value) => {
    Object.defineProperty(w.document, "hidden", { value: !value, configurable: true });
    w.document.dispatchEvent(new w.Event("visibilitychange"));
  };
  visible(false);
  const count = calls.length;
  await new Promise((r) => setTimeout(r, 2200));
  assert.equal(calls.length, count);
  visible(true);
  visible(true);
  await until(() => q(".connection")?.textContent.includes("Live"));
  assert.equal(calls.length, count + 1);
  assert.equal(w.location.hash, selected);
  close();
  visible(false);
  visible(true);
  assert.equal(calls.length, count + 1);
});

test("automatic refresh cannot keep an untouched tab awake", async (t) => {
  const { mount, q, calls, w, until } = viewer(t);
  // JSDOM dispatches its first pageshow asynchronously. Let that initial
  // resume finish before simulating five seconds of inactivity.
  const shown = new Promise((resolve) => w.addEventListener("pageshow", resolve, { once: true }));
  const later = w.setTimeout.bind(w);
  let expire;
  w.setTimeout = (fn, ms, ...args) => {
    if (ms === 5000) {
      expire = fn;
      return 0;
    }
    return later(fn, ms, ...args);
  };
  t.after(mount());
  await shown;
  await until(() => q(".connection")?.textContent.includes("Live"));
  const reads = calls.length;
  expire();
  assert.match(q(".connection").textContent, /Paused/);
  await new Promise((resolve) => setTimeout(resolve, 2200));
  assert.equal(calls.length, reads);
  w.dispatchEvent(new w.Event("focus"));
  await until(() => q(".connection")?.textContent.includes("Live"));
  assert.equal(calls.length, reads + 1);
});
