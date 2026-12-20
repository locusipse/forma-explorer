import { compare } from "./observation.js";
import { transitionCoverage } from "./conformance.js";

// Edges can move between rows when a diagram is edited. Match stable IDs
// and literal guards. Keep a queue for repeated declarations.
export function compareEdges(before, after) {
  const key = ({ from, edge }) =>
    JSON.stringify([from.id, edge.event, edge.guard, edge.to]);
  const prior = new Map(),
    changes = [];
  for (const item of before.edges) {
    if (!prior.has(key(item))) prior.set(key(item), []);
    prior.get(key(item)).push(item);
  }
  for (const item of after.edges) {
    const previous = prior.get(key(item))?.shift();
    if (!previous) changes.push({ item, change: "Added" });
    else if (before.runs && after.runs && !!previous.runs !== !!item.runs)
      changes.push({ item, change: item.runs ? "Gained" : "Lost" });
  }
  for (const list of prior.values())
    for (const item of list) changes.push({ item, change: "Removed" });
  return changes;
}

export function baselineCoverage(archive, data, branch) {
  const { graph, runs } = archive;
  const owner = data.mapping.stateMachine.owner;
  if (graph.product.id !== data.mapping.product)
    throw Error("Different product");
  const g = {
    ref: graph.product.id,
    revision: graph.hash,
    byId: new Map(
      Object.entries(graph.diagrams).map(([id, diagrams]) => [
        id,
        { id, diagrams },
      ]),
    ),
  };
  const node = g.byId.get(owner);
  const sheet = { machine: true, node, value: node.diagrams.stateMachine };
  const families = new Map();
  const first = runs[0];
  let model;
  for (const observation of runs) {
    if (
      observation.run.workflow.name !== data.run.workflow.name ||
      JSON.stringify(observation.mapping) !== JSON.stringify(first.mapping)
    )
      throw Error("Incompatible snapshot");
    const family = compare(g, sheet, observation);
    const target = branch
      ? family.branches.find(
          (b) =>
            JSON.stringify(b.path) === JSON.stringify(branch.path) &&
            b.owner === branch.owner,
        )?.model
      : family;
    if (!target) continue;
    model = target;
    families.set(observation.run.id, family);
  }
  if (!model) throw Error("No matching path");
  return {
    revision: g.revision,
    version: first.run.workflow.version,
    stats: transitionCoverage(model, branch?.path, families),
  };
}
