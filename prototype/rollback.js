// The parent owns cleanup. Scope each undo by the original command path,
// including the group and item when entering another run.
export function compensable(messages) {
  return messages.some(
    (m) =>
      m.compensate ||
      [m.loop, m.sequence, m.fanOut, ...(m.choice?.cases ?? [])].some(
        (v) => v && compensable(v.messages),
      ),
  );
}

export function rollback(result, events, cleanup, run, live) {
  const plan = [];
  let uncertain = false;
  function register(call, path) {
    if (call.compensate)
      plan.push({
        path,
        operation: call.compensate,
        key: "rollback/" + path + "/" + call.compensate,
      });
  }
  function visit(r, prefix = "") {
    if (r.steps) {
      if (r.extra) uncertain = true;
      for (const step of r.steps) {
        if (step.status === "Order differs" || step.path?.issue)
          uncertain = true;
        if (step.nested) {
          if (step.local.length && !step.nested.settled) uncertain = true;
          visit(step.nested, prefix);
        } else if (step.path) {
          for (const item of step.path.iterations ?? []) visit(item, prefix);
          for (const c of step.path.paths ?? [])
            if (c.taken) visit(c.result, prefix);
        } else if (step.ok) register(step.pair[0], prefix + step.local[0].key);
        else if (
          step.local.length &&
          !["activity.failed", "activity.cancelled"].includes(
            step.local.at(-1).type,
          ) &&
          step.local.at(-1).passed !== false
        )
          uncertain = true;
      }
    } else if (r.branches) {
      // A failed join can still contain successful work. Never rely on
      // array order in the store or compare clocks across child runs.
      const present = r.branches.filter((b) => b.child);
      if (
        present.length &&
        (!r.settled || present.length !== r.branches.length)
      )
        uncertain = true;
      for (const b of present) {
        const scope = prefix + b.child.group + "/" + b.child.item + "/";
        if (b.nested || b.ordered) visit(b.nested ?? b.ordered, scope);
        else if (b.ok) register(b.messages[0], scope + b.rule.key);
        else if (b.child.status === "completed") uncertain = true;
      }
    } else {
      const starts = new Map();
      for (const o of r.observed) {
        if (!o.match) uncertain = true;
        if (o.message.kind === "call") starts.set(o.message.id, o);
        const start = starts.get(o.message.replyTo);
        if (start && o.match && start.match)
          register(start.message, prefix + start.event.key);
      }
    }
  }
  visit(result);
  plan.reverse();
  const commands = events.filter((e) => e.key);
  const trigger = commands.at(-1);
  const origin =
    trigger &&
    commands.find(
      (e) => e.key === trigger.key && e.type === "activity.scheduled",
    );
  const activityFailed =
    trigger &&
    (trigger.type === "activity.failed" ||
      (trigger.type === "activity.completed" && trigger.passed === false));
  if (
    activityFailed &&
    (!origin?.activity ||
      origin.activity !== trigger.activity ||
      !trigger.attempt)
  )
    uncertain = true;
  const failed =
    trigger &&
    (activityFailed ||
      (trigger.type === "children.resolved" &&
        trigger.succeeded < trigger.count));
  if (!cleanup.length && run.status !== "failed") return;
  const issues = [];
  if (uncertain || new Set(plan.map((s) => s.key)).size !== plan.length)
    issues.push("Forward evidence incomplete");
  if (
    !failed ||
    (cleanup.length && trigger.seq >= cleanup[0].seq) ||
    run.status === "completed"
  )
    issues.push("No prior failure confirmed");
  const byKey = new Map(plan.map((s) => [s.key, s]));
  const activities = new Set(commands.map((e) => e.activity).filter(Boolean));
  const attempts = new Set(commands.map((e) => e.attempt).filter(Boolean));
  let pending,
    index = 0;
  for (const e of cleanup) {
    const step = byKey.get(e.key);
    if (!step) {
      issues.push("Unexpected cleanup · " + e.key);
      continue;
    }
    if (e.type === "activity.scheduled") {
      if (plan[index++] !== step) issues.push("Cleanup order differs");
      if (pending || step.start || !e.activity || activities.has(e.activity)) {
        issues.push("Overlapping or repeated cleanup");
        continue;
      }
      activities.add(e.activity);
      pending = step;
      step.start = e;
    } else if (
      pending === step &&
      step.start.activity === e.activity &&
      ["activity.completed", "activity.failed"].includes(e.type) &&
      e.attempt &&
      !attempts.has(e.attempt)
    ) {
      attempts.add(e.attempt);
      step.end = e;
      step.ok = e.type === "activity.completed" && e.passed !== false;
      pending = undefined;
    } else issues.push("Unmatched cleanup event #" + e.seq);
  }
  const done = plan.filter((s) => s.ok).length;
  const status = issues.length
    ? "Review rollback"
    : plan.some((s) => s.end && !s.ok)
      ? "Cleanup failed"
      : done === plan.length
        ? plan.length
          ? "Rollback complete"
          : "Nothing to undo"
        : live
          ? "Rolling back"
          : "Rollback incomplete";
  return {
    plan,
    done,
    status,
    issues: [...new Set(issues)],
    trigger: failed ? trigger : null,
    live,
  };
}
