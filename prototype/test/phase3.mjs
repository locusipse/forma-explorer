import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { viewer, fixture } from "./viewer.js";
const loans = JSON.parse(
  readFileSync(
    new URL("../../testdata/lending-desk.queries.json", import.meta.url),
  ),
)["/api/query/evals?ref=lending.loans"];
async function open(t, respond = () => loans, name = "lending.loans") {
  const graph = fixture();
  const ui = viewer(t, graph, "", async (id, q) =>
    q === "evals" ? respond(id) : { id, intent: "Example" },
  );
  t.after(ui.mount());
  await ui.until(() => ui.q(".home"));
  ui.click("focus:" + graph.nodes.findIndex((v) => v.name === name));
  await ui.until(() => ui.q("#body"));
  return ui;
}
test("contracts show provider terms and refresh results independently of graph revision", async (t) => {
  let count = 0;
  const { q, click, until, w } = await open(t, () => {
    count++;
    return loans;
  });
  assert.equal(count, 0);
  click("tab:Contract");
  await until(() => q(".check"));
  assert.match(
    q("#body").textContent,
    /list-of Book.*Search 10,000 books under 20ms/,
  );
  click("tab:Checks");
  await until(() => q(".outcome.fail"));
  assert.match(q("#body").textContent, /it broke/);
  assert.match(w.location.hash, /tab=Checks/);
  assert.equal(count, 2);
});
test("scope issues navigate to direct checks with stale failure and escaped measurements", async (t) => {
  const answer = structuredClone(loans);
  answer.evals[0].stale = true;
  answer.evals[0].result.measured = "<img src=x>";
  const { q, click, until } = await open(t, () => answer, "lending");
  click(q('[data-act^="checks:"]').dataset.act);
  await until(() => q(".outcome.stale"));
  assert.equal(q(".outcome.stale").textContent, "Stale · fail");
  assert.equal(q(".outcome.fail"), null);
  assert.match(q("#body").textContent, /<img src=x>/);
  assert.equal(q("#body img"), null);
});
test("wrong node response retries and shows an empty state", async (t) => {
  let retry = false;
  const { q, click, until, button } = await open(t, (id) => ({
    node: { id: retry ? id : "another" },
    evals: [],
  }));
  click("tab:Checks");
  await until(() => button("retry-detail"));
  retry = true;
  click("retry-detail");
  await until(() => q("#body")?.textContent.includes("No checks defined"));
});
test("leaving Checks ignores a delayed response", async (t) => {
  let resolve;
  const { q, click, until, w } = await open(
    t,
    () => new Promise((r) => (resolve = r)),
  );
  click("tab:Checks");
  await until(() => resolve);
  click("tab:Details");
  resolve(loans);
  await new Promise((r) => w.setTimeout(r, 10));
  assert.equal(q(".check"), null);
  assert.match(w.location.hash, /tab=Details/);
});
test("a stale failure remains visible on its ancestor and in Details", async (t) => {
  const g = fixture(),
    parent = g.nodes.find((v) => v.name === "lending"),
    child = g.nodes.find((v) => v.name === "lending.loans");
  Object.assign(parent.inside, {
    status: "stale",
    failing: [],
    stale: [child.name],
    stale_failing: [child.name],
  });
  Object.assign(child.evals, {
    status: "stale",
    counts: { stale: 1, stale_fail: 1 },
  });
  const { mount, click, until, q } = viewer(t, g);
  t.after(mount());
  await until(() => q(".home"));
  assert.match(q(".home").textContent, /stale failure inside/);
  click("focus:" + g.nodes.indexOf(parent));
  await until(() => q("#body"));
  assert.match(q("#body").textContent, /Stale failure — lending.loans/);
  click("focus:" + g.nodes.indexOf(child));
  await until(() => q("#body")?.textContent.includes("previously failed"));
});
