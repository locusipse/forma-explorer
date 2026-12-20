// Compare one ordered event stream. Reachability uses only declared edges,
// before adding any observed deviations to the diagram.
export function analyzeMachine(machine) {
  const steps = machine.steps.map((s, index) => ({
    ...s,
    index,
    visits: 0,
    next: (s.next ?? []).map((t) => ({ ...t, count: 0 })),
  }));
  const states = new Map(steps.map((s) => [s.id, s]));
  const reachable = new Set([machine.initial]);
  for (const id of reachable) {
    for (const edge of states.get(id).next) reachable.add(edge.to);
  }
  for (const s of steps) s.unreachable = !reachable.has(s.id);
  return {
    initial: machine.initial,
    steps,
    unreachable: steps.filter((s) => s.unreachable),
  };
}

const context = new Set([
  "workflow.started",
  "workflow.running",
  "workflow.status_changed",
  "activity.scheduled",
  "timer.scheduled",
]);
const text = (v) => typeof v === "string" && v.trim().length > 0;
function outcome(e) {
  if (e.type === "interaction.answered") return e.decision;
  if (e.type === "children.resolved") {
    if (
      !Number.isSafeInteger(e.count) ||
      !Number.isSafeInteger(e.succeeded) ||
      e.succeeded < 0 ||
      e.succeeded > e.count ||
      e.count < 1
    )
      return;
    return e.count === e.succeeded ? "success" : "failure";
  }
  if (
    e.passed === false ||
    /\.(failed|cancelled|expired|nondeterministic)$/.test(e.type)
  )
    return "failure";
  if (e.type.endsWith(".completed")) return "success";
}

export function replayMachine(
  machine,
  binding,
  events,
  live,
  interrupted = false,
) {
  const model = analyzeMachine(machine);
  const byId = new Map(model.steps.map((s) => [s.id, s]));
  const rules = new Map();
  if (!Array.isArray(binding?.events) || !binding.events.length)
    throw Error("Expected state machine event mappings.");
  for (const r of binding.events) {
    if (
      !text(r?.type) ||
      !text(r.event) ||
      !byId.has(r.to) ||
      (r.key !== undefined && !text(r.key)) ||
      (r.guard !== undefined && !text(r.guard)) ||
      (r.outcome !== undefined &&
        !(
          ["approve", "reject", "success", "failure"].includes(r.outcome) ||
          (r.type === "workflow.cancel_requested" &&
            ["interrupt", "cancel"].includes(r.outcome))
        ))
    )
      throw Error("Invalid state machine mapping or unknown destination.");
    const group = rules.get(r.type) ?? [];
    if (
      group.some((v) =>
        ["key", "outcome"].every(
          (k) => v[k] === undefined || r[k] === undefined || v[k] === r[k],
        ),
      )
    )
      throw Error("Overlapping state machine mappings for " + r.type + ".");
    group.push(r);
    rules.set(r.type, group);
  }
  const trail = [],
    issues = [];
  let current = byId.get(machine.initial);
  current.visits++;
  for (const event of events) {
    const candidates = rules.get(event.type);
    if (!candidates && context.has(event.type)) continue;
    const result =
      event.type === "workflow.cancel_requested"
        ? interrupted
          ? "interrupt"
          : "cancel"
        : outcome(event);
    // A negative check or partial join may never silently take a generic
    // success transition. Require a specific binding for that outcome.
    const needsResult = ["children.resolved", "interaction.answered"].includes(
      event.type,
    );
    const rule =
      needsResult && result === undefined
        ? undefined
        : candidates?.find(
            (r) =>
              (r.key === undefined || r.key === event.key) &&
              (r.outcome === result ||
                (r.outcome === undefined &&
                  !needsResult &&
                  !(
                    event.type === "activity.completed" && result === "failure"
                  ))),
          );
    const from = current;
    const to = rule && byId.get(rule.to);
    const matches = rule
      ? from.next.filter(
          (t) =>
            !t.deviation &&
            t.event === rule.event &&
            t.to === rule.to &&
            t.guard === rule.guard,
        )
      : [];
    const entry = { from, to, event, rule };
    if (matches.length === 1) {
      matches[0].count++;
    } else {
      entry.issue =
        matches.length > 1
          ? "Ambiguous transition"
          : result === "failure"
            ? "Unhandled failure"
            : !rule &&
                result === undefined &&
                ["children.resolved", "interaction.answered"].includes(
                  event.type,
                )
              ? "Incomplete evidence"
              : "Unexpected transition";
      issues.push(entry);
      from.issue = true;
      if (rule && !matches.length) {
        let edge = from.next.find(
          (t) =>
            t.deviation &&
            t.to === to.id &&
            t.event === rule.event &&
            t.guard === rule.guard,
        );
        if (!edge) {
          edge = {
            to: to.id,
            event: rule.event,
            guard: rule.guard,
            deviation: true,
            count: 0,
          };
          from.next.push(edge);
        }
        edge.count++;
      }
    }
    // A bound target re-establishes the observed state even when the
    // transition was absent. Never infer a target for an unknown command.
    if (to) {
      current = to;
      current.visits++;
    }
    trail.push(entry);
  }
  current.current = true;
  current.terminal =
    !live &&
    (current.kind === "final" || !current.next.some((t) => !t.deviation));
  if (!live && !current.terminal && !trail.at(-1)?.issue) {
    const issue = {
      from: current,
      event: events.at(-1),
      issue: "Nonterminal end",
    };
    current.issue = true;
    issues.push(issue);
  }
  return {
    ...model,
    trail,
    issues,
    live,
    unvisited: model.steps.filter((s) => !s.visits && !s.unreachable),
  };
}

// Count a loop once per root for coverage, and every time for frequency.
// The selected path keeps two slots using the same machine independent.
export function transitionCoverage(model, path, families) {
  const states = new Map(model.steps.map((s) => [s.id, s.title]));
  const edges = model.steps.flatMap((s) =>
    s.next.flatMap((edge, i) =>
      edge.deviation || s.unreachable
        ? []
        : [
            {
              from: s,
              index: i,
              edge,
              target: states.get(edge.to),
              runs: 0,
              hits: 0,
            },
          ],
    ),
  );
  const seen = new Set();
  for (const [id, family] of families) {
    if (
      seen.has(id) ||
      family.live ||
      family.problems.length ||
      family.branches.some((b) => b.model.live)
    )
      continue;
    const stream = path
      ? family.branches.find(
          (b) => JSON.stringify(b.path) === JSON.stringify(path),
        )?.model
      : family;
    if (!stream) continue;
    seen.add(id);
    for (const item of edges) {
      const count = stream.steps[item.from.index].next[item.index].count;
      if (count) item.runs++;
      item.hits += count;
    }
  }
  return {
    runs: seen.size,
    edges,
    covered: edges.filter((e) => e.runs).length,
  };
}

// Compare cohorts only after matching graph, binding and branch path.
// Edge position is stable for one pinned authored graph, even with guards.
export function coverageDelta(before, after) {
  if (!before.runs || !after.runs) return null;
  const changes = [];
  const key = ({ from, index }) => JSON.stringify([from.id, index]);
  const prior = new Map(before.edges.map((item) => [key(item), item]));
  for (const item of after.edges) {
    const previous = prior.get(key(item));
    if (Boolean(previous.runs) === Boolean(item.runs)) continue;
    changes.push({
      ...item,
      previous: previous.runs,
      change: item.runs ? "Gained" : "Lost",
    });
  }
  return changes;
}
