import { btn, esc, label, w, h } from "@locusipse/ui-framework";

export const diagramStyles = `
#body .field>span{flex:none}
.container-boundary{position:absolute;pointer-events:none;border:1.5px dashed #849bc5;border-radius:16px;background:#e3ebff44}
.surface.containers .card.service,.surface.containers .card.command-line{background:#eef5ff;border-color:#668bc7}
.surface.containers .card.outside{background:#f2f3f6}
.surface.uml .card{border-radius:2px;border:1.5px solid #626984;box-shadow:3px 3px #e5e7ee}
.surface.uml .tilelabel small{text-transform:none;letter-spacing:.25px;font-size:12px}
.surface.uml path[data-from]{stroke-dasharray:6 4;stroke:#566480}
.surface.flow path[data-from]{stroke:#087a78;stroke-width:2}
.surface.flow marker path{fill:#087a78}
.rel-list{overflow:auto;max-height:65vh;padding:0 18px 15px}
.projection-link{margin:6px 0;padding:9px 11px;border:1px solid var(--line);border-radius:9px;width:100%;text-align:left;display:block;white-space:normal;overflow-wrap:anywhere;color:var(--accent);background:var(--pale);font-weight:600}
.projection-link small{display:block;font-size:12px;line-height:1.55;margin-top:3px;color:#45546b;font-weight:400}
.projection-link:hover{border-color:var(--accent)}
`;
export function decorate(canvas, graph, id) {
  if (!["containers", "uml", "flow"].includes(id)) return;
  canvas.classList.add(id);
  if (id === "uml") {
    const tip = canvas.querySelector("marker path");
    tip.setAttribute("d", "M0 0L6 3L0 6");
    tip.setAttribute("fill", "none");
    tip.setAttribute("stroke", "#566480");
  }
  if (id !== "containers") return;
  const world = canvas.querySelector(".world");
  for (const band of graph.bands) {
    const nodes = graph.nodes.slice(band.first, band.first + band.count);
    if (nodes[0].kind === "outside") continue;
    const box = document.createElement("div");
    box.className = "container-boundary";
    const left = Math.min(...nodes.map((v) => v.x)),
      right = Math.max(...nodes.map((v) => v.x));
    Object.assign(box.style, {
      left: left - 11 + "px",
      top: band.y - 5 + "px",
      width: right - left + w + 22 + "px",
      height: nodes.at(-1).y + h + 11 - band.y + "px",
    });
    world.prepend(box);
  }
}
export function relationships(g, projection, selected) {
  const anchor = projection.owner.get(selected?.id);
  const edges = projection.edges.filter(
    (e) => !selected || e.from === anchor?.id || e.to === anchor?.id,
  );
  if (!edges.length) return "";
  return (
    (selected ? label("Diagram links · " + edges.length) : "") +
    edges
      .map((e) => {
        const a = g.byId.get(e.from),
          b = g.byId.get(e.to);
        const target = anchor === b ? a : b;
        const terms =
          e.terms ??
          (e.sources ?? [e]).map((r) => {
            const names = r.uses?.map((t) => t.name).join(", ") || "Requires";
            return r.from === e.from && r.to === e.to
              ? names
              : g.byId.get(r.from).name +
                  " → " +
                  g.byId.get(r.to).name +
                  " · " +
                  names;
          });
        return (
          '<button class="projection-link" data-act="pick:' +
          target.idx +
          '">' +
          esc(a.name + " → " + b.name) +
          terms.map((t) => "<small>" + esc(t) + "</small>").join("") +
          "</button>"
        );
      })
      .join("")
  );
}
