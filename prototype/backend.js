import ELK from "elkjs/lib/elk.bundled.js";

// A graph hash identifies structure. Evaluations can change independently.
export function backend(base, signal) {
  async function get(path) {
    const timeout = AbortSignal.timeout(10000);
    const response = await fetch(base + "api/" + path, {
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) throw Error("Forma " + response.status);
    return response.json();
  }
  let cache = new Map();
  function detail(id) {
    const current = cache;
    if (!current.has(id))
      current.set(
        id,
        get("query/node?ref=" + encodeURIComponent(id)).catch((error) => {
          current.delete(id);
          throw error;
        }),
      );
    return current.get(id);
  }
  async function load(previous) {
    const raw = await get("graph");
    if (raw.forma !== "graph-view" || raw.version !== 1)
      throw Error("Unsupported graph");
    const revision = raw.hash;
    const summary = JSON.stringify(raw.nodes);
    if (previous?.revision === revision && previous.ref === raw.product.id) {
      if (summary === previous.summary) return;
      return { summary, nodes: raw.nodes };
    }
    cache = new Map();
    const nodes = raw.nodes.map((n) => ({
      ...n,
      label: n.name.split(".").pop(),
    }));
    return {
      data: [
        {
          nodes,
          edges: raw.edges,
          revision,
          summary,
          product: "Forma",
          title: raw.product.name,
          source: revision,
          ref: raw.product.id,
          initial: (nodes.find((n) => n.kind === "system") || nodes[0])?.id,
        },
      ],
    };
  }
  return { load, detail };
}

// Only the whole-project network needs ELK. Other views have local layouts.
export function layoutNetwork(g) {
  if (!g.layout)
    g.layout = new ELK()
      .layout({
        id: "root",
        layoutOptions: {
          "elk.algorithm": "layered",
          "elk.direction": "DOWN",
          "elk.layered.spacing.nodeNodeBetweenLayers": "64",
        },
        children: g.nodes.map(({ id }) => ({ id, width: 174, height: 78 })),
        edges: g.edges.map(({ from, to }, i) => ({
          id: "e" + i,
          sources: [from],
          targets: [to],
        })),
      })
      .then(({ children }) => {
        for (const { id, x, y } of children)
          Object.assign(g.byId.get(id), { x, y });
      })
      .catch((error) => {
        delete g.layout;
        throw error;
      });
  return g.layout;
}
