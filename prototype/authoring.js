import { esc, btn } from "@locusipse/ui-framework";

export const authorStyles = `
.author{padding:16px;overflow:auto;display:grid;gap:12px;max-height:68vh}
.author textarea,.author select{width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--line);border-radius:8px;font:inherit}
.author article{border-top:1px solid var(--line);padding:10px 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5}
.author small{color:var(--dim);display:block}
.author .textlink{display:block;white-space:normal;text-align:left;height:auto;padding:10px 0}
.diagnostics{position:absolute;inset:0;background:white;z-index:500;overflow:auto;padding:5%;overflow-wrap:anywhere}
`;

export async function notes(body, id, request, readOnly = false) {
  body.innerHTML = "<p>Loading notes…</p>";
  const path = "notes?node=" + encodeURIComponent(id);
  try {
    const items = await request(path);
    if (!Array.isArray(items)) throw Error("Invalid notes response");
    body.innerHTML = readOnly
      ? `<div class="author"><p>Read-only: notes are added in the project itself.</p><div></div></div>`
      : `<form class="author"><label>New note<textarea required rows="4"></textarea></label><button class="border" type="submit">Add note</button><output role="status"></output><div></div></form>`;
    const form = body.querySelector(".author"),
      text = form.querySelector("textarea"),
      save = form.querySelector("button"),
      output = form.querySelector("output");
    function render() {
      form.querySelector("div").innerHTML =
        items
          .map(
            (n) =>
              `<article><small>${esc(n.at)}</small>${esc(n.text)}</article>`,
          )
          .join("") || "No notes yet.";
    }
    render();
    if (readOnly) return;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (save.disabled || !text.value.trim()) return;
      save.disabled = text.disabled = true;
      output.textContent = "Saving…";
      try {
        const note = await request("notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ node: id, text: text.value.trim() }),
        });
        items.push(note);
        text.value = "";
        render();
        output.textContent = "Note saved";
      } catch {
        output.textContent =
          "Could not confirm the save. Check notes before retrying.";
      } finally {
        save.disabled = text.disabled = false;
      }
    };
  } catch {
    body.innerHTML = btn("retry-detail", "Retry notes", "Activity", "border");
  }
}

export function queue(g, dialog, modal, request) {
  dialog(
    "Author queue",
    `<div class="author"><label>System<select><option value="">All systems</option>${[...g.systems.values()].map((n) => `<option value="${esc(n.name)}">${esc(n.name)}</option>`).join("")}</select></label><div role="status"></div></div>`,
  );
  const select = modal.querySelector("select"),
    list = modal.querySelector('[role="status"]');
  let cursor = 0;
  select.onchange = async () => {
    const current = ++cursor;
    list.textContent = "Loading queue…";
    try {
      const answer = await request(
        "query/queue" +
          (select.value ? "?ref=" + encodeURIComponent(select.value) : ""),
      );
      if (cursor !== current) return;
      list.innerHTML =
        answer.queue
          .map((item) => {
            const n = g.byId.get(item.id);
            return n
              ? btn(
                  "focus:" + n.idx,
                  item.name +
                    " · " +
                    item.kind +
                    " · " +
                    item.minted_at.slice(0, 10),
                  "ChevronRight",
                  "textlink",
                )
              : esc(item.name);
          })
          .join("") || "No open proposals or questions.";
    } catch {
      if (current === cursor) list.textContent = "Could not load the queue.";
    }
  };
  select.onchange();
}
