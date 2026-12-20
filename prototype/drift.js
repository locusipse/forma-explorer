import { esc, btn } from "@locusipse/ui-framework";

function canonical(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}
export function drift(g, graph) {
  if (graph.product.id !== g.ref) throw Error("Different product");
  const before = new Map(graph.nodes.map((n) => [n.id, n]));
  const changes = [];
  for (const n of g.nodes) {
    const old = before.get(n.id);
    if (!old) changes.push({ node: n, title: "Added " + n.kind });
    else {
      if (n.name !== old.name)
        changes.push({ node: n, title: "Renamed from " + old.name });
      if (n.parent !== old.parent || n.kind !== old.kind)
        changes.push({ node: n, title: "Changed parent or kind" });
      const previous = graph.diagrams?.[n.id] ?? {};
      for (const type of new Set([
        ...Object.keys(previous),
        ...Object.keys(n.diagrams ?? {}),
      ])) {
        if (canonical(previous[type]) !== canonical(n.diagrams?.[type]))
          changes.push({
            node: n,
            title:
              (previous[type] === undefined
                ? "Added "
                : n.diagrams?.[type] === undefined
                  ? "Removed "
                  : "Changed ") + type.replace(/([A-Z])/g, " $1").toLowerCase(),
          });
      }
    }
    before.delete(n.id);
  }
  for (const old of before.values())
    changes.push({ name: old.name, title: "Removed " + old.kind });
  const key = (e) => canonical({ ...e, uses: e.uses?.map(canonical).sort() });
  const edges = new Map(graph.edges.map((e) => [key(e), e]));
  const names = new Map(graph.nodes.map((n) => [n.id, n.name]));
  function link(e, verb) {
    const name = (id) => g.byId.get(id)?.name ?? names.get(id) ?? id;
    changes.push({
      node: g.byId.get(e.from),
      name: name(e.from),
      title:
        verb +
        " · " +
        e.kind +
        " → " +
        name(e.to) +
        (e.uses?.length ? " · " + e.uses.map((u) => u.name).join(", ") : ""),
    });
  }
  for (const e of g.edges) if (!edges.delete(key(e))) link(e, "Added");
  for (const e of edges.values()) link(e, "Removed");
  return changes;
}
export function driftPanel(g, archive) {
  if (!archive) return "";
  try {
    const changes = drift(g, archive.graph);
    return `<section class="drift"><h2>Architecture drift <span>${changes.length} change${changes.length === 1 ? "" : "s"}</span></h2><p>Graph ${esc(archive.graph.hash.slice(0, 8))} → ${esc(g.revision.slice(0, 8))}</p>
  ${changes.map(({ node, name, title }) => (node ? btn((node.kind === "feature" ? "thread:" : "focus:") + node.idx, node.name + " · " + title, "ChevronRight", "textlink") : `<p>${esc(name)} · ${esc(title)}</p>`)).join("") || "No changes to nodes, diagrams or links."}</section>`;
  } catch {
    return '<p class="notice">Architecture baseline unavailable for this product.</p>';
  }
}
