import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
export const fixture = (name = "lending-desk") =>
  JSON.parse(read("../../testdata/" + name + ".graph-view.json"));
const bundle = read("../../dist/prototype.js");
export function viewer(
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
    pretendToBeVisual: true,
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
        w.JSON.parse(
          JSON.stringify(
            id
              ? await respond(id, new URL(path).pathname.split("/").pop())
              : graph,
          ),
        ),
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
