import { authored, sheets } from "./authored.js";
import { flows } from "./flows.js";
// Diagrams share the graph's node identities. A collapsed edge retains every
// concrete requirement so the inspector can explain why it appears.
export const diagrams = [
  { id: "scope", title: "Drill-down" },
  {
    id: "product",
    title: "Product features",
    description: "Product features and the systems they touch",
  },
  {
    id: "decisions",
    title: "Decisions and proposals",
    description: "Records, citations and the nodes they concern",
  },
  {
    id: "containers",
    title: "C4 · Containers",
    description:
      "Services and commands inside system boundaries · arrows show requirements",
  },
  {
    id: "flow",
    title: "Data flow",
    description: "Arrows follow declared inputs, outputs and access modes",
  },
  {
    id: "uml",
    title: "UML · Components",
    description: "Dashed arrows point from each component to its dependencies",
  },
  {
    id: "context",
    title: "System context",
    description: "Systems and external dependencies",
  },
  {
    id: "subsystems",
    title: "Subsystems",
    description: "Top-level components and their combined dependencies",
  },
  {
    id: "components",
    title: "All components",
    description: "Components grouped by owner · direct requirements",
  },
  {
    id: "dependencies",
    title: "Feature dependencies",
    description: "Minimum dependency distance from any feature",
  },
];
export function choices(g) {
  return [
    ...diagrams.filter((d) => d.id !== "dependencies" || g.features.length),
    ...authored.filter((d) => sheets(g, d.id).length),
  ];
}
export function diagram(g, id) {
  if (id === "decisions") {
    const records =
      g.records ??
      g.nodes.filter((n) =>
        ["decision", "proposal", "question"].includes(n.kind),
      );
    const context = new Set(
      g.edges.filter((e) => e.kind === "about").map((e) => g.byId.get(e.to)),
    );
    const groups = [
      ["Records", records],
      ["Context", [...context].filter((n) => n && !records.includes(n))],
    ].filter(([, v]) => v.length);
    const owner = new Map(groups.flatMap(([, v]) => v.map((n) => [n.id, n])));
    const edges = g.edges
      .filter(
        (e) =>
          ["about", "supersedes", "cites"].includes(e.kind) &&
          owner.has(e.from) &&
          owner.has(e.to),
      )
      .map((e) => ({ ...e, terms: [e.kind] }));
    return { groups, owner, edges };
  }
  if (id === "product") {
    const features = g.features.filter((n) => n.audience === "product");
    const owner = new Map(),
      edges = [],
      systems = new Set();
    for (const f of features) {
      owner.set(f.id, f);
      const targets = new Set([f.system]);
      for (const e of g.from.get(f.id) ?? [])
        if (e.kind === "requires") {
          const target = g.byId.get(e.to);
          targets.add(target?.kind === "system" ? target.name : target?.system);
        }
      for (const name of targets) {
        const system = g.byName.get(name);
        if (system?.kind !== "system") continue;
        systems.add(system);
        owner.set(system.id, system);
        edges.push({
          from: f.id,
          to: system.id,
          kind: "touches",
          terms: ["Touches"],
        });
      }
    }
    return {
      groups: [
        ["Product features", features],
        ["Systems", [...systems]],
      ].filter(([, v]) => v.length),
      owner,
      edges,
    };
  }
  if (id === "flow") return flows(g);
  const containers = id === "containers";
  if (id === "dependencies") return dependencyLayers(g);
  const limit = id === "context" ? 1 : id === "subsystems" ? 2 : Infinity;
  const owner = new Map(),
    groups = new Map();
  function visit(v, depth, system, ancestor) {
    const runtime = depth === 1 || ["command-line", "service"].includes(v.kind);
    const shown = depth > limit || (containers && !runtime) ? ancestor : v;
    owner.set(v.id, shown);
    if (shown === v) {
      const title =
        v.kind === "outside"
          ? "External"
          : !containers && depth === 1
            ? "Systems"
            : system.name;
      const key =
        depth === 1 && (!containers || v.kind === "outside")
          ? title
          : system.id;
      if (!groups.has(key)) groups.set(key, [title, []]);
      const kindLabel = containers
        ? {
            "command-line": "CLI application",
            service: "Service",
            outside: "External",
            system: "System scope",
          }[v.kind]
        : id === "uml"
          ? v.kind === "system"
            ? "«subsystem»"
            : v.kind === "outside"
              ? "«external»"
              : "«component»"
          : null;
      groups.get(key)[1].push(kindLabel ? { ...v, kindLabel } : v);
    }
    for (const child of g.tree.children(v.id))
      visit(child, depth + 1, system, shown);
  }
  for (const v of g.tree.children()) visit(v, 1, v);
  const pairs = new Map();
  for (const edge of g.edges) {
    if (edge.kind !== "requires") continue;
    const from = owner.get(edge.from),
      to = owner.get(edge.to);
    if (!from || !to || from === to) continue;
    const key = from.idx + ":" + to.idx;
    if (!pairs.has(key))
      pairs.set(key, {
        from: from.id,
        to: to.id,
        kind: "requires",
        sources: [],
      });
    pairs.get(key).sources.push(edge);
  }
  if (containers) {
    // Keep a system endpoint only when a requirement cannot be assigned to
    // an individual application, or no runnable child is recorded.
    const used = new Set([...pairs.values()].flatMap((e) => [e.from, e.to]));
    const hidden = new Set();
    for (const [key, [, items]] of groups) {
      if (items.length > 1 && items[0].kind === "system" && !used.has(key)) {
        hidden.add(items.shift().id);
      }
    }
    for (const [id, node] of owner) if (hidden.has(node.id)) owner.delete(id);
  }
  const ordered = [
    groups.get("Systems"),
    ...Array.from(groups.entries())
      .filter(([k]) => k !== "Systems" && k !== "External")
      .map(([, v]) => v),
    groups.get("External"),
  ].filter(Boolean);
  return { groups: ordered, edges: [...pairs.values()], owner };
}
function dependencyLayers(g) {
  const queue = [...g.features],
    depth = new Map(queue.map((v) => [v.id, 0])),
    groups = [];
  for (const v of queue) {
    const d = depth.get(v.id);
    groups[d] ??= [
      d === 0 ? "Features" : d === 1 ? "Direct" : "Depth " + d,
      [],
    ];
    groups[d][1].push(v);
    for (const edge of g.from.get(v.id) ?? []) {
      if (edge.kind !== "requires" || depth.has(edge.to)) continue;
      depth.set(edge.to, d + 1);
      queue.push(g.byId.get(edge.to));
    }
  }
  return {
    groups,
    edges: g.edges.filter(
      (e) => e.kind === "requires" && depth.has(e.from) && depth.has(e.to),
    ),
    owner: new Map(queue.map((v) => [v.id, v])),
  };
}
