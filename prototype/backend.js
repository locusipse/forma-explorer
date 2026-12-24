import ELK from "elkjs/lib/elk.bundled.js";

// A graph hash identifies structure. Evaluations can change independently.
// prefix names another project's graph, as "projects/<ID>/".
export function backend(base, signal, refusal, prefix = "") {
  async function get(path, options) {
    const timeout = AbortSignal.timeout(10000);
    const response = await fetch(base + "api/" + prefix + path, {
      ...options,
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      if (response.status === 409) refusal?.(body);
      throw Error(body.error || "Forma " + response.status);
    }
    return response.json();
  }
  let cache = new Map();
  function query(name, id) {
    const key = name + ":" + id;
    const current = cache;
    if (!current.has(key))
      current.set(
        key,
        get("query/" + name + "?ref=" + encodeURIComponent(id))
          .then((answer) => {
            const fields = {
              evals: ["node", "evals"],
              thread: ["feature", "components"],
              dependents: ["component", "features"],
              neighbours: ["node", "requires", "required_by"],
            }[name];
            if (
              fields &&
              (answer[fields[0]]?.id !== id ||
                fields.slice(1).some((field) => !Array.isArray(answer[field])))
            )
              throw Error("Unexpected Forma answer");
            if (name === "evals") current.delete(key);
            return answer;
          })
          .catch((error) => {
            current.delete(key);
            throw error;
          }),
      );
    return current.get(key);
  }
  async function load(previous) {
    // Authored diagrams change with the graph revision. Poll only the summary.
    const raw = await get(previous ? "graph" : "graph?diagrams=1");
    if (raw.forma !== "graph-view" || raw.version !== 1)
      throw Error("Unsupported graph");
    const revision = raw.hash;
    const summary = JSON.stringify(raw.nodes);
    if (previous?.revision === revision && previous.ref === raw.product.id) {
      if (summary === previous.summary) return;
      return { summary, nodes: raw.nodes };
    }
    if (previous) return load();
    cache = new Map();
    const nodes = raw.nodes.map((n) => ({
      ...n,
      diagrams: raw.diagrams?.[n.id],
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
          title: raw.project?.name ?? raw.product.name,
          source: revision,
          ref: raw.product.id,
          initial: (nodes.find((n) => n.kind === "system") || nodes[0])?.id,
        },
      ],
    };
  }
  return { get, load, detail: (id) => query("node", id), query };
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
          "elk.edgeRouting": "ORTHOGONAL",
          "elk.layered.mergeEdges": "false",
          "elk.spacing.edgeEdge": "12",
          "elk.spacing.nodeNode": "36",
          "elk.layered.spacing.nodeNodeBetweenLayers": "64",
        },
        children: g.nodes.map(({ id }) => ({ id, width: 226, height: 78 })),
        edges: g.edges.map(({ from, to }, i) => ({
          id: "e" + i,
          sources: [from],
          targets: [to],
        })),
      })
      .then(({ children, edges }) => {
        g.networkEdges = edges.map(({ id, sections }) => {
          const section = sections?.[0];
          return {
            ...g.edges[Number(id.slice(1))],
            points: section
              ? [
                  section.startPoint,
                  ...(section.bendPoints || []),
                  section.endPoint,
                ]
              : undefined,
          };
        });
        for (const { id, x, y } of children)
          Object.assign(g.byId.get(id), { x, y });
      })
      .catch((error) => {
        delete g.layout;
        throw error;
      });
  return g.layout;
}
