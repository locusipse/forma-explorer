import { esc } from "@locusipse/ui-framework";

export const inboxStyles = `
#modal.wide{width:min(1100px,96vw);max-width:none;margin-inline:auto}
.inbox{padding:16px;overflow:auto;display:grid;gap:16px;max-height:calc(88vh - 60px);align-content:start}
.inbox .change,.inbox .list{display:grid;gap:14px;align-content:start}
.inbox form,.inbox .answer{display:grid;gap:10px;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--pale)}
.inbox textarea,.inbox input[type=text]{width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--line);border-radius:8px;font:inherit;background:white}
.inbox .bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.inbox .bar input[type=text]{flex:1 1 180px;width:auto}
.inbox h3{margin:0;font-size:14px}
.inbox p{margin:0;line-height:1.5;overflow-wrap:anywhere;white-space:pre-wrap}
.inbox small{color:var(--dim)}
.inbox article{border-top:1px solid var(--line);padding:10px 0;display:grid;gap:6px}
.inbox .pill{font-size:12px;border-radius:99px;padding:2px 9px;border:1px solid var(--line);background:white;white-space:nowrap}
.inbox .pill.new,.inbox .pill.open{background:#fff4da;color:#744800;border-color:#ecd39a}
.inbox .pill.accepted,.inbox .pill.stated{background:#e4f5ea;color:#17603a;border-color:#a9d9bb}
.inbox .pill.rejected{background:#fde8e6;color:#8c2318;border-color:#eeb4ad}
.inbox .pill.inferred{background:#fff4da;color:#744800;border-color:#ecd39a}
.inbox .link{background:none;border:0;padding:0;color:var(--accent);font:inherit;text-align:left;justify-self:start;cursor:pointer;text-decoration:underline}
.inbox .sides{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px;align-items:start}
.inbox .part{display:grid;grid-template-columns:auto 1fr;gap:8px;padding:8px;border-radius:8px;border:1px solid transparent;align-items:start}
.inbox .part.on{border-color:var(--accent);background:var(--tint)}
.inbox ol.lines{margin:0;padding:8px 0;border:1px solid var(--line);border-radius:8px;list-style:none;max-height:46vh;overflow:auto;background:white}
.inbox ol.lines li{display:grid;grid-template-columns:3em 1fr;gap:8px;padding:2px 10px;white-space:pre-wrap;overflow-wrap:anywhere}
.inbox ol.lines li.on{background:var(--tint);box-shadow:inset 3px 0 var(--accent)}
.inbox ol.lines li.unused{color:var(--dim)}
.inbox ol.lines small{text-align:right;user-select:none}
.inbox pre{margin:0;padding:8px 0;border:1px solid var(--line);border-radius:8px;overflow:auto;max-height:46vh;font-size:12px;background:white}
.inbox pre div{padding:0 10px;min-height:1.4em}
.inbox pre .cut{color:var(--dim);background:var(--pale)}
.inbox pre .gone{background:#fde8e6}.inbox pre .come{background:#e4f5ea}
.inbox .warn{padding:10px;border-radius:8px;background:#fde8e6;color:#8c2318}
.inbox summary{cursor:pointer;overflow-wrap:anywhere}
`;

const pill = (word) =>
  `<span class="pill ${esc(word).replace(/ /g, "-")}">${esc(word)}</span>`;
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
const span = ({ first, last }) =>
  first === last ? "line " + first : "lines " + first + " to " + last;

// Marks the lines of two texts that the other does not have in the same order.
// A pair too long to compare is shown unmarked.
export function compareLines(before, after) {
  const split = (text) =>
    text == null || text === "" ? [] : text.replace(/\n$/, "").split("\n");
  const a = split(before),
    b = split(after);
  if (a.length * b.length > 4e6)
    return [a, b].map((v) => v.map((text) => ({ text, same: true })));
  const w = b.length + 1,
    common = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i * w + j] =
        a[i] === b[j]
          ? common[(i + 1) * w + j + 1] + 1
          : Math.max(common[(i + 1) * w + j], common[i * w + j + 1]);
  const left = a.map((text) => ({ text, same: false })),
    right = b.map((text) => ({ text, same: false }));
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) left[i++].same = right[j++].same = true;
    else if (common[(i + 1) * w + j] >= common[i * w + j + 1]) i++;
    else j++;
  }
  return [left, right];
}

// A drop is kept word for word, so a file is read as it is: a text that is not
// UTF-8 is refused, and a byte order mark stays.
export async function readFile(file) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    throw Error(file.name + " is not a UTF-8 text file");
  }
}

const send = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function inbox(dialog, modal, request, notice = "") {
  dialog(
    "Inbox",
    `<div class="inbox"><form>
      <h3>Drop something in</h3>
      <textarea rows="5" aria-label="Text to drop" placeholder="A brain dump, notes, a conversation. It is kept word for word."></textarea>
      <div class="bar"><input type="file" aria-label="Or a text file"><input type="text" aria-label="Name (optional)" placeholder="Name (optional)"><button class="border" type="submit">Add to inbox</button></div>
      <output role="status">${esc(notice)}</output>
    </form><div class="list">Loading inbox…</div></div>`,
    "wide",
  );
  const form = modal.querySelector(".inbox form"),
    list = modal.querySelector(".inbox .list"),
    text = form.querySelector("textarea"),
    file = form.querySelector("[type=file]"),
    name = form.querySelector("[type=text]"),
    save = form.querySelector("button"),
    said = form.querySelector("output");
  // Once the dialog shows something else, an answer that is late draws nothing.
  const here = () => modal.contains(form);
  file.onchange = () => {
    text.disabled = !!file.files.length;
    said.textContent = file.files.length
      ? "The file is dropped as it is, and the text box is not used."
      : "";
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    const picked = file.files[0];
    if (!picked && !text.value.trim()) {
      said.textContent = "Write something, or choose a file.";
      return;
    }
    save.disabled = true;
    said.textContent = "Adding…";
    let sent = false;
    try {
      const body = { text: picked ? await readFile(picked) : text.value };
      if (picked) body.file = picked.name;
      if (name.value.trim()) body.name = name.value.trim();
      sent = true;
      const drop = await request("inbox", send(body));
      if (!here()) return;
      text.value = name.value = file.value = "";
      text.disabled = false;
      said.textContent = drop.name + " is in the inbox.";
      await show();
    } catch (error) {
      // An answer that refuses has a status. Without one the drop may be there.
      said.textContent =
        error.status || !sent
          ? error.message
          : "Could not confirm the drop. Look in the inbox before you try again.";
    } finally {
      save.disabled = false;
    }
  };
  async function show() {
    let answer;
    try {
      answer = await request("inbox");
      if (answer.forma !== "inbox" || answer.version !== 1)
        throw Error("This viewer cannot read the inbox of this Forma.");
    } catch (error) {
      if (!here()) return;
      if (error.status === 404) form.remove();
      list.textContent =
        error.status === 404
          ? "This version of Forma serves no inbox. Update it to use one."
          : "Could not load the inbox. " + error.message;
      return;
    }
    if (!here()) return;
    const change = (c) =>
      `<div class="bar">${pill(c.status)}<button class="link" data-change="${esc(c.id)}">${c.status === "open" ? "Review" : "Read"} ${esc(c.name)}</button>${c.undo ? `<small>to undo: ${esc(c.undo)}</small>` : ""}</div>`;
    const known = new Set(answer.drops.map((d) => d.id));
    const loose = answer.changes.filter((c) => !known.has(c.from));
    const drops = [...answer.drops].reverse();
    list.innerHTML =
      `<h3>${plural(answer.drops.length, "drop")}</h3>` +
      (drops
        .map(
          (d) =>
            `<article><div class="bar">${pill(d.status)}<b>${esc(d.name)}</b>${d.unplaced.length ? `<small>not used: ${d.unplaced.map(span).join(", ")}</small>` : ""}</div>${answer.changes
              .filter((c) => c.from === d.id)
              .map(change)
              .join("")}</article>`,
        )
        .join("") || "<p>Nothing has been dropped yet.</p>") +
      (loose.length
        ? "<h3>Other change sets</h3>" +
          loose.map((c) => "<article>" + change(c) + "</article>").join("")
        : "");
    for (const b of list.querySelectorAll("[data-change]"))
      b.onclick = () => review(dialog, modal, request, b.dataset.change);
  }
  return show();
}

function impactOf({ nodes, units, evals }) {
  const names = (label, items) =>
    items.length
      ? `<p><b>${label}:</b> ${items.map((n) => esc(n.name)).join(", ")}</p>`
      : "";
  return (
    names("Adds", nodes.added) +
    names("Changes", nodes.changed) +
    names("Removes", nodes.removed) +
    names("Makes stale", units) +
    (evals.length ? `<p><b>Evals to redo:</b> ${evals.length}</p>` : "")
  );
}

// Leaves out the lines that are far from any change, and says how many.
export function nearChanges(lines, around = 3) {
  const near = lines.map((_, i) =>
    lines.slice(Math.max(0, i - around), i + around + 1).some((l) => !l.same),
  );
  const out = [];
  for (let i = 0; i < lines.length; ) {
    let end = i;
    while (end < lines.length && !near[end]) end++;
    if (end - i > 1) out.push({ cut: end - i });
    else if (end > i) out.push(lines[i]);
    if (end < lines.length) out.push(lines[end++]);
    i = end;
  }
  return out;
}

function fileOf(f) {
  const [before, after] = compareLines(f.before, f.after);
  const side = (title, lines, mark) =>
    `<div><small>${title}</small><pre>${nearChanges(lines).map((l) => l.cut ? `<div class="cut">… ${l.cut} lines unchanged</div>` : `<div${l.same ? "" : ` class="${mark}"`}>${esc(l.text)}</div>`).join("")}</pre></div>`;
  const does =
    f.before == null ? "added" : f.after == null ? "removed" : "changed";
  return `<details open><summary><b>${esc(f.name || f.node)}</b> <small>${esc(f.kind)} · ${esc(f.path.split("/").slice(1).join("/"))} · ${does}</small></summary><div class="sides">${
    f.before == null
      ? "<div><small>Before</small><p>Not there.</p></div>"
      : side("Before", before, "gone")
  }${
    f.after == null
      ? "<div><small>After</small><p>Removed.</p></div>"
      : side("After", after, "come")
  }</div></details>`;
}

export async function review(dialog, modal, request, id, notice = "") {
  dialog(
    "Change set",
    '<div class="inbox"><button class="link back">Back to the inbox</button><div class="change">Loading change set…</div></div>',
    "wide",
  );
  const box = modal.querySelector(".inbox .change");
  const here = () => modal.contains(box);
  modal.querySelector(".inbox .back").onclick = () =>
    inbox(dialog, modal, request);
  let c;
  try {
    c = await request("change?ref=" + encodeURIComponent(id));
    if (c.forma !== "change-view" || c.version !== 1)
      throw Error("This viewer cannot read the change sets of this Forma.");
  } catch (error) {
    if (here())
      box.textContent = "Could not load the change set. " + error.message;
    return;
  }
  if (!here()) return;
  const items = c.report?.items || [],
    open = c.status === "open";
  const unused = new Set();
  for (const s of c.drop?.unplaced || [])
    for (let i = s.first; i <= s.last; i++) unused.add(i);
  const part = (it, i) =>
    `<div class="part" data-part="${i}">${pill(it.mark)}<div><small>${esc(it.does)} · ${esc(it.name)} · ${esc(it.part)}</small><p>${esc(it.value)}</p>${
      it.mark === "stated"
        ? `<button class="link" data-lines="${i}">${esc(span(it))} of the drop</button>`
        : "<small>Not in the drop: the model filled it in.</small>"
    }</div></div>`;
  const inferred = items.filter((it) => it.mark !== "stated").length;
  const moves =
    (c.report?.answers || [])
      .map((q) => `<p>${open ? "Accepting it marks" : "It marks"} the question <b>${esc(q)}</b> answered.</p>`)
      .join("") +
    (c.report?.replaces || [])
      .map((d) => `<p>${open ? "Accepting it marks" : "It marks"} the decision <b>${esc(d)}</b> superseded.</p>`)
      .join("");
  box.innerHTML = `
    ${notice ? `<p class="warn" role="alert">${esc(notice)}</p>` : ""}
    <div class="bar">${pill(c.status)}<b>${esc(c.name)}</b>${c.undo ? `<small>to undo: ${esc(c.undo)}</small>` : ""}</div>
    ${c.text ? `<p>${esc(c.text)}</p>` : ""}
    ${c.notes ? `<p><b>Sent back:</b> ${esc(c.notes)}</p>` : ""}
    ${open && !c.applies ? `<p class="warn">It cannot be accepted as the graph is now. ${esc(c.why || "")}</p>` : ""}
    ${moves}
    ${c.report?.impact ? impactOf(c.report.impact) : ""}
    <div class="sides">
      ${items.length ? `<div><h3>${plural(items.length, "part")}, ${inferred} inferred</h3>${items.map(part).join("")}</div>` : ""}
      ${c.drop ? `<div><h3>The drop: ${esc(c.drop.name)}</h3><ol class="lines">${c.drop.lines.map((l, i) => `<li data-line="${i + 1}"${unused.has(i + 1) ? ' class="unused" title="No part uses this line"' : ""}><small>${i + 1}</small><span>${esc(l)}</span></li>`).join("")}</ol>${unused.size ? "<small>No part uses the grey lines.</small>" : ""}</div>` : ""}
    </div>
    ${c.files.length ? "<h3>Before and after</h3>" + c.files.map(fileOf).join("") : `<details><summary>The change as it is kept</summary><pre>${c.diff.split("\n").map((l) => `<div class="${/^\+(?!\+\+ )/.test(l) ? "come" : /^-(?!-- )/.test(l) ? "gone" : ""}">${esc(l)}</div>`).join("")}</pre></details>`}
    ${
      open
        ? `<div class="answer"><h3>Your answer</h3><p>It is accepted whole or sent back. Nothing is committed to git.</p>
      <textarea rows="3" aria-label="Notes for sending it back" placeholder="What should change? Needed to send it back."></textarea>
      <div class="bar"><button class="border accept"${c.applies ? "" : " disabled"}>Accept all of it</button><button class="border reject">Send back with notes</button></div><output role="status"></output></div>`
        : ""
    }`;
  for (const b of box.querySelectorAll("[data-lines]"))
    b.onclick = () => {
      const it = items[b.dataset.lines];
      for (const on of box.querySelectorAll(".on")) on.classList.remove("on");
      b.closest(".part").classList.add("on");
      for (let i = it.first; i <= it.last; i++) {
        const line = box.querySelector(`[data-line="${i}"]`);
        line?.classList.add("on");
        if (i === it.first) line?.scrollIntoView({ block: "nearest" });
      }
    };
  if (!open) return;
  const notes = box.querySelector(".answer textarea"),
    accept = box.querySelector(".accept"),
    reject = box.querySelector(".reject"),
    said = box.querySelector(".answer output");
  async function answer(status) {
    if (accept.disabled && reject.disabled) return;
    const body = { ref: c.id, status, hash: c.hash };
    if (status === "rejected") {
      body.notes = notes.value.trim();
      if (!body.notes) {
        said.textContent = "Say what should change, then send it back.";
        notes.focus();
        return;
      }
    }
    accept.disabled = reject.disabled = true;
    said.textContent = "Sending…";
    try {
      await request("change", send(body));
      if (here())
        await inbox(
          dialog,
          modal,
          request,
          c.name +
            (status === "accepted"
              ? " is accepted, and its change is in the graph."
              : " is sent back, and nothing in the design changed."),
        );
    } catch (error) {
      if (!here()) return;
      if (error.status === 412)
        return review(
          dialog,
          modal,
          request,
          id,
          "It changed since you opened it, so nothing was done. Read it again before you answer.",
        );
      said.textContent = error.status
        ? error.message
        : "Could not confirm the answer. Open the change set again to see its status.";
      if (error.status) {
        accept.disabled = !c.applies;
        reject.disabled = false;
      }
    }
  }
  accept.onclick = () => answer("accepted");
  reject.onclick = () => answer("rejected");
}
