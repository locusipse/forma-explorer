import { btn, row, icon, esc, label } from "@locusipse/ui-framework";
export const analysisStyles = `
.scopebar,.routebar{display:flex;align-items:center;gap:8px;padding:8px 0;overflow:auto;color:var(--dim);font-size:12px}
.scopebar button,.routebar button{flex:none;color:var(--accent);font-weight:550;padding:5px 8px;background:var(--tint);border-radius:6px}
.scopebar .choice{margin:0;display:flex;align-items:center;gap:8px;min-width:0}
.scopebar select{max-width:min(300px,55vw);text-overflow:ellipsis}
#diagram{flex-wrap:wrap}
#diagram .choice{flex:none}
#representation{overflow-wrap:anywhere}
#representation:empty{display:none}
.routebar:empty{display:none}
.routebar svg{flex:none}
.world .lane-title{position:absolute;pointer-events:none;white-space:nowrap;font-size:14px;color:#524588;font-weight:650;background:#f8f7fc;padding:3px 7px;border-radius:5px}
.insbody .impact-note{color:var(--dim);font-size:13px;line-height:1.55;padding:5px}
#inspect>.views{gap:12px;padding:0 12px}
.overview .lane-title{font-size:min(var(--readable),18px)}
.world .lane-title{max-width:170px;text-overflow:ellipsis;overflow:hidden}
@media(max-width:600px){#head .views button svg{display:none}#head .views button{font-size:12px}#head .views{flex-wrap:wrap;row-gap:0}}
#head .views{gap:clamp(10px,1.3vw,22px)}
`;
export function impactPanel(g, node, result, kindIcon) {
  const direct = (g.to.get(node.id) || []).filter((e) => e.kind === "requires");
  return (
    '<p class="impact-note">Features that depend on ' +
    esc(node.name) +
    ". Choose a feature to trace its dependency path.</p>" +
    label("Affected features · " + result.features.length) +
    (result.features
      .map((f) =>
        row(
          "trace:" + g.byId.get(f.id).idx,
          "Route",
          f.name,
          f.depth === 1
            ? "Direct dependency"
            : "Indirect · " + f.depth + " steps",
          "",
          icon("ChevronRight", 14),
        ),
      )
      .join("") ||
      '<p class="impact-note">No dependent features reported.</p>') +
    label("Directly required by · " + direct.length) +
    (direct
      .map((e) => {
        const v = g.byId.get(e.from);
        return row(
          "focus:" + v.idx,
          kindIcon(v),
          v.name,
          e.uses?.map((u) => u.name).join(", ") || v.kind,
        );
      })
      .join("") || '<p class="impact-note">No incoming requirements.</p>')
  );
}
export function pathBar(path) {
  return path.length
    ? path
        .map((v) => btn("pick:" + v.idx, v.label, "", "", v.name))
        .join(icon("ChevronRight", 14))
    : "No recorded requirement path for this selection.";
}
export function paintBands(canvas, bands) {
  const world = canvas.querySelector(".world");
  for (const band of bands) {
    const el = document.createElement("span");
    el.className = "lane-title";
    el.textContent = band.title + " · " + band.count;
    el.style.left = band.x + "px";
    el.style.top = band.y + "px";
    world.append(el);
  }
}
