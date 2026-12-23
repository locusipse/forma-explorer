import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { inbox, review, compareLines, nearChanges, readFile } from "../inbox.js";
import { backend } from "../backend.js";
import { viewer } from "./viewer.js";

const answers = JSON.parse(
  readFileSync(
    new URL("../../testdata/lending-desk.inbox.json", import.meta.url),
  ),
);
const read = (path) => structuredClone(answers[path]);
const change = () => read("/api/change?ref=overdue-books");
const failure = (status, message) => Object.assign(Error(message), { status });

function page(respond = () => {}) {
  const modal = new JSDOM("<dialog></dialog>").window.document.querySelector(
    "dialog",
  );
  modal.ownerDocument.defaultView.HTMLElement.prototype.scrollIntoView =
    () => {};
  const writes = [];
  const request = async (path, options) => {
    if (options) writes.push([path, JSON.parse(options.body)]);
    const own = respond(path, options, writes.length);
    if (own instanceof Error) throw own;
    if (own) return own;
    if (path === "inbox" && options)
      return { id: "DROP-1", name: "drop-1", status: "new", unplaced: [] };
    if (path === "inbox") return read("/api/inbox");
    if (options) return { id: "x", status: "accepted", said: "" };
    return change();
  };
  const dialog = (_, html) => (modal.innerHTML = html);
  const q = (sel) => modal.querySelector(sel);
  const all = (sel) => [...modal.querySelectorAll(sel)];
  return { modal, dialog, request, writes, q, all };
}
const submit = (p) => p.q("form").onsubmit({ preventDefault() {} });

test("the inbox lists drops with their change sets, newest first", async () => {
  const p = page();
  await inbox(p.dialog, p.modal, p.request);
  assert.deepEqual(
    p.all("article b").map((b) => b.textContent),
    ["second-thoughts", "desk-notes"],
  );
  assert.match(p.all("article")[1].textContent, /line 1, lines 5 to 7/);
  assert.match(p.q("[data-change]").textContent, /Review overdue-books/);
  assert.equal(p.writes.length, 0);
});

test("a drop is sent as it was typed, and only on submit", async () => {
  const p = page();
  await inbox(p.dialog, p.modal, p.request);
  await submit(p);
  assert.equal(p.writes.length, 0);
  p.q("textarea").value = "  One.\n\n<b>two</b>  ";
  await submit(p);
  assert.deepEqual(p.writes, [["inbox", { text: "  One.\n\n<b>two</b>  " }]]);
  assert.equal(p.q("textarea").value, "");
  assert.match(p.q("output").textContent, /drop-1 is in the inbox/);
});

test("a file is dropped byte for byte, with its name", async () => {
  const p = page();
  await inbox(p.dialog, p.modal, p.request);
  const text = "\ufeffOne.\r\nTwo.";
  Object.defineProperty(p.q("[type=file]"), "files", {
    value: [new File([text], "notes.md")],
  });
  p.q("[type=text]").value = " talk ";
  await submit(p);
  assert.deepEqual(p.writes, [
    ["inbox", { text, file: "notes.md", name: "talk" }],
  ]);
  await assert.rejects(
    readFile(new File([new Uint8Array([0xff, 0xfe])], "x.bin")),
    /x\.bin is not a UTF-8/,
  );
});

test("a refused drop keeps the text, and a lost answer is not called a failure", async () => {
  for (const [error, said] of [
    [failure(400, "the name is already used"), /already used/],
    [Error("network"), /Could not confirm the drop/],
  ]) {
    const p = page((path, options) => options && error);
    await inbox(p.dialog, p.modal, p.request);
    p.q("textarea").value = "Keep me.";
    await submit(p);
    assert.match(p.q("output").textContent, said);
    assert.equal(p.q("textarea").value, "Keep me.");
    assert.equal(p.q("form button").disabled, false);
  }
});

test("a Forma with no inbox says so and takes no drop", async () => {
  const p = page(() => failure(404, "no such route"));
  await inbox(p.dialog, p.modal, p.request);
  assert.match(p.q(".list").textContent, /serves no inbox/);
  assert.equal(p.q("form"), null);
});

test("a change set marks each part and links a stated one to its lines", async () => {
  const p = page();
  await review(p.dialog, p.modal, p.request, "overdue-books");
  const parts = p.all(".part");
  assert.equal(parts.length, 7);
  assert.equal(p.all(".part .stated").length, 2);
  assert.equal(p.all(".part .inferred").length, 5);
  assert.equal(p.all(".part [data-lines]").length, 2);
  p.all("[data-lines]")[0].onclick();
  assert.deepEqual(
    p.all("li.on").map((l) => l.dataset.line),
    ["3"],
  );
  p.all("[data-lines]")[1].onclick();
  assert.deepEqual(
    p.all("li.on").map((l) => l.dataset.line),
    ["4"],
  );
  assert.deepEqual(
    p.all("li.unused").map((l) => l.dataset.line),
    ["1", "5", "6", "7"],
  );
  assert.match(p.q(".change").textContent, /Makes stale: lending.desk, lending.loans/);
  const loans = p
    .all("details")
    .find((d) => /lending\.loans/.test(d.textContent));
  assert.match(loans.querySelector(".come").textContent, /overdue|A copy/);
  assert.match(loans.querySelector(".cut").textContent, /lines unchanged/);
  assert.equal(p.writes.length, 0);
});

test("text from the graph and the drop is escaped", async () => {
  const c = change(),
    bad = "<img src=x>";
  c.text = c.notes = c.why = c.drop.lines[0] = c.report.items[0].value = bad;
  c.report.answers = c.report.replaces = [bad];
  c.files[0].after = c.files[0].name = bad;
  c.applies = false;
  const p = page((path) => path.startsWith("change") && c);
  await review(p.dialog, p.modal, p.request, "x");
  assert.equal(p.q("img"), null);
  assert.ok(p.q(".change").textContent.includes(bad));
});

test("accepting repeats the hash that was read and returns to the inbox", async () => {
  const p = page();
  await review(p.dialog, p.modal, p.request, "overdue-books");
  await p.q(".accept").onclick();
  const c = change();
  assert.deepEqual(p.writes, [
    ["change", { ref: c.id, status: "accepted", hash: c.hash }],
  ]);
  assert.match(p.q("form output").textContent, /overdue-books is accepted/);
});

test("sending back needs notes", async () => {
  const p = page();
  await review(p.dialog, p.modal, p.request, "overdue-books");
  await p.q(".reject").onclick();
  assert.equal(p.writes.length, 0);
  p.q(".answer textarea").value = " Not renewals. ";
  await p.q(".reject").onclick();
  assert.equal(p.writes[0][1].status, "rejected");
  assert.equal(p.writes[0][1].notes, "Not renewals.");
});

test("a change set that moved is shown again and not answered", async () => {
  let reads = 0;
  const p = page((path, options) => {
    if (options) return failure(412, "changed");
    if (!path.startsWith("change")) return;
    const c = change();
    if (reads++) c.hash = "later";
    return c;
  });
  await review(p.dialog, p.modal, p.request, "overdue-books");
  await p.q(".accept").onclick();
  assert.match(p.q("[role=alert]").textContent, /nothing was done/);
  assert.equal(p.writes.length, 1);
  await p.q(".accept").onclick();
  assert.equal(p.writes[1][1].hash, "later");
});

test("a change set that does not apply cannot be accepted, and one answered has no buttons", async () => {
  const c = change();
  c.applies = false;
  c.why = "another change took the line";
  c.files = [];
  let p = page((path) => path.startsWith("change") && c);
  await review(p.dialog, p.modal, p.request, "x");
  assert.equal(p.q(".accept").disabled, true);
  assert.equal(p.q(".reject").disabled, false);
  assert.match(p.q(".warn").textContent, /took the line/);
  assert.match(p.q("details pre").textContent, /An overdue book/);
  c.status = "accepted";
  p = page((path) => path.startsWith("change") && c);
  await review(p.dialog, p.modal, p.request, "x");
  assert.equal(p.q(".answer"), null);
  assert.equal(p.q(".warn"), null);
});

test("lines are compared in order", () => {
  const show = (side) => side.map((l) => (l.same ? " " : "*") + l.text);
  const [a, b] = compareLines("one\ntwo\nthree\n", "one\n2\nthree\nfour\n");
  assert.deepEqual(show(a), [" one", "*two", " three"]);
  assert.deepEqual(show(b), [" one", "*2", " three", "*four"]);
  assert.deepEqual(compareLines(undefined, "x")[0], []);
});

test("lines far from a change are left out, and counted", () => {
  const text = (n, i) => Array.from({ length: n }, (_, k) => (k === i ? "new" : "l" + k)).join("\n");
  const [, after] = compareLines(text(20, -1), text(20, 10));
  const shown = nearChanges(after);
  assert.deepEqual(shown[0], { cut: 7 });
  assert.deepEqual(shown.at(-1), { cut: 6 });
  assert.equal(shown.filter((l) => !l.cut).length, 7);
  assert.equal(
    shown.reduce((n, l) => n + (l.cut || 1), 0),
    20,
  );
  assert.deepEqual(nearChanges([{ text: "a", same: true }]), [
    { text: "a", same: true },
  ]);
});

test("an error carries the status of the answer", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({
    ok: false,
    status: 412,
    json: async () => ({ error: "read it again" }),
  }));
  await assert.rejects(backend("/").get("change"), {
    status: 412,
    message: "read it again",
  });
});

test("the sidebar opens the inbox", async (t) => {
  const v = viewer(t);
  v.w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  v.mount();
  await v.until(() => v.button("inbox"));
  v.click("inbox");
  await v.until(() => v.q(".inbox form"));
  assert.ok(v.q('[data-act="close"]'));
});
