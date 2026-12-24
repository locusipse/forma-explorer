// Links to other projects: what the viewer says of them, how it draws them
// and the address of the linked graph. A server that sends no links gets none
// of this.
import { btn, esc, icon, label, w, h } from "@locusipse/ui-framework";

export const projectOf = (url) =>
  new URLSearchParams(String(url || "").replace(/^#/, "")).get("project") || "";

// The linked graph, at the node that exposes the item when that is known.
export function linkRoute(link) {
  const params = new URLSearchParams({
    project: link.other_project,
    view: link.item_node ? "Neighbors" : "Overview",
  });
  if (link.item_node) {
    params.set("tab", "Details");
    params.set("sel", link.item_node);
  }
  return "#" + params;
}

// Only a project this machine has can be opened.
export const canOpen = (link) => !!link.other_project_name;
const projectName = (link) => link.other_project_name || link.other_project;
const itemName = (link) => link.item_names?.join(", ") || link.item;
const versions = (count) => count + (count === 1 ? " version" : " versions");

// The one or two words the drawing has room for. A current link that is not
// behind has none.
function stateWord(link) {
  if (link.state === "current")
    return link.versions_behind > 0 ? "behind" : "";
  return link.state;
}
export function stateText(link) {
  const behind =
    link.versions_behind > 0
      ? " Behind by " + versions(link.versions_behind) + "."
      : link.versions_behind === null && link.state === "changed"
        ? " The versions behind cannot be counted."
        : "";
  return (
    ({
      current: "Current.",
      changed: "Changed: the item differs from the one last checked.",
      // The server's words follow and say why.
      broken: "Broken.",
      unresolved: "Unresolved.",
    }[link.state] ?? "State: " + link.state + ".") + behind
  );
}

export function linkSection(n) {
  const links = n.links ?? [];
  if (!links.length) return "";
  return (
    label("Outside this graph · " + links.length) +
    links
      .map(
        (link, i) =>
          '<section class="outlink ' +
          (stateWord(link) ? "attention" : "") +
          '"><div>' +
          icon("ExternalLink", 14) +
          "<b>" +
          esc(projectName(link)) +
          "</b></div><p>Uses " +
          esc(itemName(link)) +
          " · " +
          (link.follow === "pinned" ? "pinned" : "follows the latest") +
          '</p><p class="outstate">' +
          esc(stateText(link)) +
          "</p>" +
          (link.problem ? "<p>" + esc(link.problem) + "</p>" : "") +
          (canOpen(link)
            ? btn(
                "open-link:" + i,
                "Open " + projectName(link),
                "ExternalLink",
                "border wide",
              )
            : "") +
          "</section>",
      )
      .join("")
  );
}

// A tag under each card that has links. It hangs right of the middle, where
// the edges leave the card.
export function markLinks(canvas, graph, g) {
  const world = canvas?.querySelector(".world");
  if (!world) return;
  const doc = canvas.ownerDocument;
  const marks = new Map(
    [...world.querySelectorAll(".outmark")].map((el) => [el.dataset.node, el]),
  );
  for (const v of graph.nodes) {
    const node = g.byId.get(v.id),
      links = node?.links ?? [];
    if (!links.length) continue;
    const words = links.map(stateWord).filter(Boolean);
    const name =
      links.length === 1 ? projectName(links[0]) : links.length + " links";
    const full = links
      .map(
        (link) =>
          "Link to " +
          projectName(link) +
          ", " +
          itemName(link) +
          ". " +
          stateText(link) +
          (link.problem ? " " + link.problem : ""),
      )
      .join(" ");
    let mark = marks.get(v.id);
    marks.delete(v.id);
    if (!mark) {
      mark = doc.createElement("button");
      mark.dataset.node = v.id;
      mark.dataset.act = "link-mark:" + node.idx;
      Object.assign(mark.style, {
        left: v.x + w / 2 + 8 + "px",
        top: v.y + h - 3 + "px",
      });
      world.append(mark);
    }
    mark.className = "outmark" + (words.length ? " attention" : "");
    mark.title = full;
    mark.setAttribute("aria-label", full);
    // A long name is cut short, never the state.
    const html =
      icon("ExternalLink", 11) +
      "<span>" +
      esc(name) +
      "</span>" +
      (words.length ? "<b>· " + esc(words[0]) + "</b>" : "");
    if (mark.dataset.html !== html) {
      mark.innerHTML = html;
      mark.dataset.html = html;
    }
  }
  for (const stale of marks.values()) stale.remove();
}

// The bar over a linked graph, with the way back.
export function linkBar(project, back) {
  return (
    "<span>" +
    icon("ExternalLink", 14) +
    "Linked project <b>" +
    esc(project) +
    "</b> · read-only</span>" +
    btn("back-project", "Back to " + back, "ArrowLeft", "border")
  );
}

export const linkStyles = `
.outmark{position:absolute;height:19px;max-width:136px;padding:0 6px;gap:4px;background:#f2f3f6;border:1.5px dashed #849bc5;border-radius:6px;color:#40465c;font-size:11px;z-index:1}
.outmark:hover{background:#e8ebf2}
.outmark span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.outmark b{flex:none;font-weight:600}
.outmark.attention{border-color:#875109;color:#875109}
.outlink{border:1.5px dashed #849bc5;background:#f2f3f6;border-radius:10px;padding:9px 11px;margin:8px 0}
.outlink>div{display:flex;align-items:center;gap:6px}
.outlink p{margin:5px 0;line-height:1.5}
.outlink.attention .outstate{color:#875109;font-weight:600}
.outlink button{white-space:normal;background:white}
.linkbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 12px;padding:8px 20px;background:#f2f3f6;border-bottom:1.5px dashed #849bc5;color:#40465c}
.linkbar span{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0}
.linkbar button{background:white;white-space:normal}
.diagnostics button{margin:8px 8px 0 0;vertical-align:top}
`;
