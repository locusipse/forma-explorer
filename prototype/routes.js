export const isRecord = (n) =>
  ["decision", "proposal", "question"].includes(n.kind);
export const isMap = (s) => ["Neighbors", "Network", "Thread"].includes(s.view);
export function route(g, s) {
  const params = new URLSearchParams({ ref: g.ref, view: s.view });
  if (isMap(s)) {
    params.set("tab", s.tab);
    for (const k of ["sel", "focus", "feature"])
      if (g.nodes[s[k]]) params.set(k, g.nodes[s[k]].id);
  }
  return "#" + params;
}
export function decode(g, base, url) {
  const p = new URLSearchParams(url.replace(/^#/, "")),
    state = base(g.idx);
  const missing = () => ({
    ...base(g.idx),
    notice: "This link is no longer available. Showing the product overview.",
  });
  if (!url) return state;
  if (p.get("ref") !== g.ref) return missing();
  const view = p.get("view");
  if (view === "Guide" || view === "Overview") return { ...state, view };
  if (!g.nodes.length || !["Neighbors", "Network", "Thread"].includes(view))
    return missing();
  state.view = view;
  for (const k of ["sel", "focus", "feature"]) {
    if (!p.has(k)) continue;
    const v = g.byId.get(p.get(k));
    if (!v || (k === "feature" && v.kind !== "feature")) {
      if (
        k === "sel" ||
        (k === "focus" && view === "Neighbors") ||
        (k === "feature" && view === "Thread")
      )
        return missing();
      continue;
    }
    state[k] = v.idx;
  }
  if (view === "Thread") {
    if (!g.features.length) return missing();
    if (!p.has("sel")) state.sel = state.feature;
  }
  if (view === "Neighbors" && !p.has("focus")) state.focus = state.sel;
  if (["Details", "Notes", "Contract", "JSON"].includes(p.get("tab")))
    state.tab = p.get("tab");
  return state;
}
