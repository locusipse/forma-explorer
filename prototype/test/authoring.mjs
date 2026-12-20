import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { notes } from "../authoring.js";
import { backend } from "../backend.js";
test("notes are escaped and saved only by an explicit submit", async () => {
  const body = new JSDOM().window.document.body;
  const writes = [];
  await notes(body, "node", (path, options) => {
    if (!options) return [{ at: "today", text: "<img>" }];
    const value = JSON.parse(options.body);
    writes.push(value);
    return { ...value, at: "today" };
  });
  assert.equal(body.querySelector("img"), null);
  assert.equal(writes.length, 0);
  body.querySelector("textarea").value = " hello ";
  await body.querySelector("form").onsubmit({ preventDefault() {} });
  assert.deepEqual(writes, [{ node: "node", text: "hello" }]);
  assert.equal(body.querySelectorAll("article").length, 2);
});
test("lint diagnostics propagate from query errors", async (t) => {
  const payload = { error: "bad graph", problems: [{ line: 4 }] };
  t.mock.method(globalThis, "fetch", async () => ({
    ok: false,
    status: 409,
    json: async () => payload,
  }));
  let shown;
  const { query } = backend("/", undefined, (body) => (shown = body));
  await assert.rejects(query("node", "a"), /bad graph/);
  assert.deepEqual(shown, payload);
});
