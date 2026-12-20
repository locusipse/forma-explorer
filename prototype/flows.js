// Only the contract definitions are stable for a graph revision. Keep the live
// evaluation outcomes out of this cache.
export async function loadContracts(g, query, current) {
  const pending = [
    ...new Set(g.edges.filter((e) => e.kind === "requires").map((e) => e.from)),
  ];
  const cache = (g.contracts ??= new Map());
  let failed = false;
  async function worker() {
    while (pending.length && current() && !failed) {
      const id = pending.pop();
      if (cache.has(id)) continue;
      try {
        const { evals } = await query("evals", id);
        const details = evals
          .filter((e) => e.kind === "contract")
          .map((e) => e.detail);
        if (details.some((d) => !g.byId.has(d?.provider)))
          throw Error("Missing contract provider");
        cache.set(id, details);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(4, pending.length) }, worker),
  );
}
export function flows(g) {
  const pairs = new Map(),
    owner = new Map();
  function add(from, to, term, role, values) {
    if (role === "input" || role === "output") {
      if (!values?.length) return;
    }
    const a = g.byId.get(from),
      b = g.byId.get(to);
    if (!a || !b || a === b) return;
    const key = a.idx + ":" + b.idx;
    if (!pairs.has(key))
      pairs.set(key, { from, to, kind: "requires", terms: [] });
    const label =
      term + " · " + role + (values?.length ? " · " + values.join(", ") : "");
    const terms = pairs.get(key).terms;
    if (!terms.includes(label)) terms.push(label);
    owner.set(from, a);
    owner.set(to, b);
  }
  for (const e of g.edges) {
    if (e.kind !== "requires") continue;
    const contract = g.contracts?.get(e.from)?.find((d) => d.provider === e.to);
    for (const use of e.uses ?? []) {
      const x = contract?.exposes?.find((t) => t.name === use.name);
      add(e.from, e.to, use.name, "input", x?.takes);
      add(e.to, e.from, use.name, "output", x?.gives);
      if (use.access === "read" && !x?.gives?.length)
        add(e.to, e.from, use.name, "read");
      if (use.access === "write" && !x?.takes?.length)
        add(e.from, e.to, use.name, "write");
    }
  }
  const groups = new Map();
  for (const v of g.nodes) {
    if (!owner.has(v.id)) continue;
    const title =
      v.kind === "feature"
        ? "Features"
        : v.kind === "outside"
          ? "External"
          : v.kind === "system"
            ? "Systems"
            : v.system || "Components";
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(v);
  }
  return { groups: [...groups], owner, edges: [...pairs.values()] };
}
