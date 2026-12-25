import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { viewer, fixture } from "./viewer.js";
import { backend } from "../backend.js";

const queries = JSON.parse(
  readFileSync(
    new URL("../../testdata/linked.queries.json", import.meta.url),
    "utf8",
  ),
);
const site = fixture("linked"),
  shop = fixture("linked-project"),
  of = "/api/projects/" + shop.project.id + "/";
const node = (name) => site.nodes.findIndex((n) => n.name === name);
const api = shop.nodes.find((n) => n.name === "api");

// The server of a project with links, and of the project it links to.
function server(t, { hash = "", graph = site, broken } = {}) {
  const asked = [];
  const answer = (url) => {
    asked.push(url.pathname);
    if (url.pathname.startsWith("/api/projects/")) {
      if (broken || url.pathname !== of + "graph")
        return url.pathname.endsWith("/notes")
          ? [{ at: "today", text: "Theirs" }]
          : { refused: 404, error: "project shop: project.json is broken" };
      return shop;
    }
    if (url.pathname === "/api/notes") return [];
    return graph;
  };
  const page = viewer(t, answer, hash, async (id, name, url) => {
    asked.push(url.pathname);
    const key = url.pathname + "?ref=";
    const known = Object.entries(queries).find(
      ([k]) =>
        k.startsWith(key) &&
        (k.endsWith(id) ||
          k.endsWith(
            [...site.nodes, ...shop.nodes].find((n) => n.id === id)?.name,
          )),
    )?.[1];
    if (known?.node) return known;
    return { id, node: { id }, text: "Guide", intent: "About " + id };
  });
  return { ...page, asked };
}
const open = (name) =>
  "#ref=" +
  site.product.id +
  "&view=Neighbors&tab=Details&sel=" +
  site.nodes[node(name)].id;

test("each state of a link is said in words, in the details and on the drawing", async (t) => {
  for (const [name, words, mark, openable] of [
    ["app.current", /Current\./, "shop", true],
    [
      "app.behind",
      /Changed: .*Behind by 1 version\./,
      "shop· changed",
      true,
    ],
    ["app.broken", /Broken\..*no longer exposes/s, "shop· broken", true],
    ["app.unresolved", /Unresolved\..*no project of this machine/s, null, false],
  ]) {
    const { mount, q, until, button } = server(t, { hash: open(name) });
    const close = mount();
    await until(() => q(".outlink"));
    assert.match(q(".outlink").textContent, words, name);
    assert.equal(!!button("open-link:0"), openable, name);
    const drawn = q('button[data-act="link-mark:' + node(name) + '"]');
    if (mark) assert.equal(drawn.textContent, mark);
    else assert.match(drawn.textContent, /PRJ-.*· unresolved/);
    assert.match(drawn.getAttribute("aria-label"), words);
    close();
  }
});

test("a link that is behind but unchanged says both", async (t) => {
  const graph = structuredClone(site);
  graph.nodes[node("app.current")].links[0].versions_behind = 2;
  const { mount, q, until } = server(t, { graph, hash: open("app.current") });
  const close = mount();
  await until(() => q(".outlink"));
  assert.match(q(".outstate").textContent, /Current\. Behind by 2 versions\./);
  assert.equal(q(".outmark.attention span").textContent, "shop");
  assert.equal(q(".outmark.attention b").textContent, "· behind");
  close();
});

test("a link opens the other graph at the item's node, read-only, and leads back", async (t) => {
  const { mount, q, until, click, button, w, asked } = server(t, {
    hash: open("app.behind"),
  });
  const close = mount();
  await until(() => q(".outlink"));
  assert.equal(q(".linkbar").hidden, true);
  click("open-link:0");
  await until(() => q("#body") && !q(".linkbar").hidden);
  assert.match(q(".linkbar").textContent, /Linked project shop · read-only/);
  assert.match(q(".linkbar").textContent, /Back to app\.behind/);
  const bar = q(".linkbar button");
  assert.equal(bar.getRootNode().activeElement, bar);
  assert.match(q(".crumb").textContent, /shop.*api/);
  assert.equal(w.document.title, "api · shop · Forma");
  assert.match(w.location.hash, new RegExp("project=" + shop.project.id));
  assert.match(w.location.hash, new RegExp("sel=" + api.id));
  assert.ok(asked.includes(of + "graph"));
  assert.ok(asked.includes(of + "query/node"));
  assert.equal(button("view:Overview") !== null, true);

  click("tab:Notes");
  await until(() => q("#body article"));
  assert.equal(q("#body form"), null);
  assert.equal(q("#body textarea"), null);
  assert.match(q("#body").textContent, /Read-only.*Theirs/s);
  assert.ok(asked.includes(of + "notes"));
  click("view:Overview");
  await until(() => q(".home"));
  assert.equal(button("report"), null);
  assert.equal(q(".linkbar").hidden, false);

  click("back-project");
  await until(() => q(".outlink"));
  assert.equal(q(".linkbar").hidden, true);
  assert.equal(w.document.activeElement?.id, "host");
  assert.doesNotMatch(w.location.hash, /project=/);
  assert.match(w.location.hash, new RegExp(site.nodes[node("app.behind")].id));
  close();
});

test("the browser's back and forward cross projects, and a reload stays", async (t) => {
  const { mount, q, until, click, w } = server(t, {
    hash: open("app.current"),
  });
  let close = mount();
  await until(() => q(".outlink"));
  click("link-mark:" + node("app.current"));
  await until(() => q("#body") && !q(".linkbar").hidden);
  const there = w.location.hash;
  w.history.back();
  await until(() => q(".outlink") && q(".linkbar").hidden);
  w.history.forward();
  await until(() => q("#body") && !q(".linkbar").hidden);
  assert.equal(w.location.hash, there);
  close();
  close = mount();
  await until(() => q("#body") && !q(".linkbar").hidden);
  assert.equal(w.location.hash, there);
  assert.match(q(".linkbar").textContent, /Back to app\.current/);
  close();
});

test("an address that names a project opens it without a product", async (t) => {
  const { mount, q, until, click } = server(t, {
    hash: "#project=" + shop.project.id + "&view=Neighbors&sel=" + api.id,
  });
  const close = mount();
  await until(() => q("#body") && !q(".linkbar").hidden);
  assert.match(q(".linkbar").textContent, /Back to the served project/);
  click("back-project");
  await until(() => q(".home") && q(".linkbar").hidden);
  close();
});

test("a broken project gives the server's words and a way back", async (t) => {
  const { mount, q, until, click } = server(t, {
    hash: open("app.current"),
    broken: true,
  });
  const close = mount();
  await until(() => q(".outlink"));
  click("open-link:0");
  await until(() => /project\.json is broken/.test(q(".diagnostics").textContent));
  assert.equal(q(".diagnostics").hidden, false);
  click("back-project");
  await until(() => q(".outlink") && q(".diagnostics").hidden);
  close();
});

test("a link whose state changes is redrawn on the next read", async (t) => {
  const graph = structuredClone(site);
  const { mount, q, until } = server(t, { graph, hash: open("app.current") });
  const close = mount();
  await until(() => q(".outlink"));
  assert.equal(q(".outmark.attention b")?.textContent, undefined);
  const link = graph.nodes[node("app.current")].links[0];
  link.state = "changed";
  const mark = () =>
    q('button[data-act="link-mark:' + node("app.current") + '"]');
  // The viewer reads again two seconds after the last read.
  await new Promise((r) => setTimeout(r, 2200));
  await until(() => mark().classList.contains("attention"));
  assert.match(q(".outstate").textContent, /Changed/);
  close();
});

test("a server that sends no links shows none", async (t) => {
  const g = fixture(),
    { mount, q, until, click, w } = viewer(t, g);
  const close = mount();
  await until(() => q(".home"));
  click("focus:0");
  await until(() => q("#body .field"));
  assert.equal(q(".outlink"), null);
  assert.equal(q(".outmark"), null);
  assert.equal(q(".linkbar").hidden, true);
  assert.doesNotMatch(w.location.hash, /project=/);
  close();
});

test("another project's requests go under its ID", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(new URL(url).pathname + new URL(url).search);
    return { ok: true, json: async () => structuredClone(shop) };
  });
  const prefix = "projects/" + shop.project.id + "/";
  const { load, get } = backend(
    "https://example.test/",
    undefined,
    undefined,
    prefix,
  );
  const [data] = (await load()).data;
  assert.equal(data.title, "shop");
  await get("notes?node=a");
  assert.deepEqual(asked, [of + "graph?diagrams=1", of + "notes?node=a"]);
});
