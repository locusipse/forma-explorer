import { routeRows } from "@locusipse/ui-framework";
// Forma owns membership. Only draw paths backed by recorded requires edges.
export function dependencyPath(g, feature, target, allowed) {
  const queue = [feature],
    previous = new Map([[feature.id, null]]);
  for (const v of queue) {
    if (v.id === target.id) {
      const path = [];
      for (let node = v; node; node = previous.get(node.id)) path.push(node);
      return path.reverse();
    }
    for (const edge of g.from.get(v.id) ?? []) {
      if (
        edge.kind !== "requires" ||
        previous.has(edge.to) ||
        !allowed.has(edge.to)
      )
        continue;
      previous.set(edge.to, v);
      queue.push(g.byId.get(edge.to));
    }
  }
  return [];
}

export function threadGroups(g, feature, answer) {
  const components = answer.components.map((c) => g.byId.get(c.id));
  const ids = new Set([feature.id, ...components.map((v) => v.id)]);
  const systems = new Set();
  for (const node of [feature, ...components]) {
    const system = node.kind === "system" ? node : g.systems.get(node.system);
    if (system) systems.add(system);
  }
  const groups = [
    ["Feature", [feature]],
    ["Outside", components.filter((v) => v.kind === "outside")],
    ["Systems", [...systems]],
    [
      "Components",
      components.filter((v) => v.kind !== "outside" && v.kind !== "system"),
    ],
  ];
  return { groups, ids };
}

export function mapGroups(g, scope, answer) {
  const children = g.tree.children(scope?.id);
  if (!scope)
    return [
      ["Systems", children.filter((v) => v.kind === "system")],
      ["External dependencies", children.filter((v) => v.kind !== "system")],
    ];
  const seen = new Set([scope.id, ...children.map((n) => n.id)]);
  function rim(refs) {
    const list = [];
    for (const ref of refs)
      if (!seen.has(ref.id)) {
        seen.add(ref.id);
        list.push(g.byId.get(ref.id));
      }
    return list;
  }
  return [
    ["Required by", rim(answer.required_by)],
    ["Selected scope", [scope]],
    ["Inside " + scope.name, children],
    ["Requires", rim(answer.requires)],
  ];
}

export const columnsFor = (width) =>
  Math.max(1, Math.floor((width - 12) / 178));
export function lanes(g, groups, width, requirements = g.edges) {
  const columns = columnsFor(width);

  const nodes = [],
    bands = [],
    ids = new Set();
  let y = 0;
  for (const [title, items] of groups) {
    if (!items.length) continue;

    const span = Math.min(columns, items.length) * 248;
    bands.push({
      first: nodes.length,
      title,
      count: items.length,
      x: -span / 2 + 11,
      y: y - 32,
    });
    for (let i = 0; i < items.length; i++) {
      const v = items[i];
      const rowWidth = Math.min(
        columns,
        items.length - Math.floor(i / columns) * columns,
      );
      nodes.push({
        ...v,
        topInset: i === 0 ? 172 : 0,
        x: ((i % columns) - rowWidth / 2) * 248 + 11,
        y: y + Math.floor(i / columns) * 106,
      });
      ids.add(v.id);
    }
    y += Math.ceil(items.length / columns) * 106 + 48;
  }
  const edges = requirements.filter(
    (e) =>
      (e.kind === "requires" || requirements !== g.edges) &&
      ids.has(e.from) &&
      ids.has(e.to),
  );
  const result = routeRows(nodes, edges, { header: 34 });
  for (const band of bands) band.y = result.nodes[band.first].y - 34;
  return { ...result, bands };
}
