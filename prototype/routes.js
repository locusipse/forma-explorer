import { authored, sheets } from "./authored.js";
import { choices } from "./projections.js";
export const isRecord = (n) =>
  ["decision", "proposal", "question"].includes(n.kind);
export const isMap = (s) =>
  ["Map", "Neighbors", "Network", "Thread"].includes(s.view);
export function route(g, s) {
  const params = new URLSearchParams({ ref: g.ref, view: s.view });
  if (g.project) params.set("project", g.project);
  if (isMap(s)) {
    params.set("tab", s.tab);
    if (s.view === "Map" && s.diagram) params.set("diagram", s.diagram);
    if (s.run) params.set("run", s.run);
    if (s.view === "Map" && s.sheet) params.set("sheet", s.sheet);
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
  // A link into another project names no product: it is not yet read.
  if (p.get("ref") !== g.ref && (p.has("ref") || !p.has("project")))
    return missing();
  const view = p.get("view");
  if (view === "Guide" || view === "Overview") return { ...state, view };
  if (
    !g.nodes.length ||
    !["Map", "Neighbors", "Network", "Thread"].includes(view)
  )
    return missing();
  state.view = view;
  if (view === "Map") {
    state.sel = state.focus = -1;
    const id = p.get("diagram");
    if (id && id !== "scope" && choices(g).some((d) => d.id === id))
      state.diagram = id;
    if (authored.some((d) => d.id === id)) {
      const all = sheets(g, id);
      if (
        !all.length ||
        (p.has("sheet") && !all.some((v) => v.id === p.get("sheet")))
      )
        return missing();
      state.sheet = p.get("sheet") || all[0].id;
      if (
        (id === "sequence" ||
          id === "states" ||
          all.find((v) => v.id === state.sheet)?.derived) &&
        p.get("run")
      )
        state.run = p.get("run");
    }
  }
  for (const k of ["sel", "focus", "feature"]) {
    if (!p.has(k)) continue;
    const v = g.byId.get(p.get(k));
    if (!v || (k === "feature" && v.kind !== "feature")) {
      if (
        k === "sel" ||
        (k === "focus" && ["Map", "Neighbors"].includes(view)) ||
        (k === "feature" && view === "Thread")
      )
        return missing();
      continue;
    }
    state[k] = v.idx;
  }
  if (
    view === "Map" &&
    state.focus >= 0 &&
    !g.tree.children(g.nodes[state.focus].id).length
  )
    return missing();
  if (view === "Thread") {
    if (!g.features.length) return missing();
    if (!p.has("sel")) state.sel = state.feature;
  }
  if (view === "Neighbors" && !p.has("focus")) state.focus = state.sel;
  if (
    [
      "Impact",
      "Details",
      "Notes",
      "Document",
      "Checks",
      "Contract",
      "JSON",
    ].includes(p.get("tab"))
  )
    state.tab = p.get("tab");
  return state;
}
