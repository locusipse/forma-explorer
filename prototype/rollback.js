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
        limit: call.compensationPolicy?.maxAttempts ?? 1,
        manual: call.compensationPolicy?.manualRetry === true,
        outcomes: [],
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
  // Each phase consumes a contiguous slice of the root history. Replaying
  // the same prefix after a restart reconstructs exactly the same cursor.
  const activities = new Set(commands.map((e) => e.activity).filter(Boolean));
  const attempts = new Set(commands.map((e) => e.attempt).filter(Boolean));
  const requests = new Set();
  let cursor = 0;
  function activity(step, key, limit) {
    const start = cleanup[cursor];
    if (!start) return;
    if (
      start.key !== key ||
      start.type !== "activity.scheduled" ||
      !start.activity ||
      activities.has(start.activity)
    ) {
      issues.push("Cleanup order or activity differs at #" + start.seq);
      return;
    }
    activities.add(start.activity);
    cursor++;
    if (key === step.key) step.start = start;
    else step.resume = start;
    while (cursor < cleanup.length) {
      const e = cleanup[cursor];
      if (
        e.key !== key ||
        e.activity !== start.activity ||
        !e.attempt ||
        attempts.has(e.attempt) ||
        ![
          "activity.completed",
          "activity.failed",
          "activity.retry_scheduled",
        ].includes(e.type)
      ) {
        issues.push("Unmatched cleanup event #" + e.seq);
        return;
      }
      attempts.add(e.attempt);
      cursor++;
      step.outcomes.push(e);
      if (e.type !== "activity.retry_scheduled") return e;
      if (step.outcomes.length >= limit) {
        issues.push("Cleanup attempt limit exceeded at #" + e.seq);
        return;
      }
    }
  }
  for (const step of plan) {
    const end = activity(step, step.key, step.limit);
    if (!end) break;
    step.ok = end.type === "activity.completed" && end.passed !== false;
    if (step.ok || !step.manual) {
      step.end = end;
      continue;
    }
    step.exhausted = end;
    if (step.outcomes.length !== step.limit) {
      issues.push("Cleanup stopped before exhaustion");
      break;
    }
    const request = cleanup[cursor];
    if (!request) break;
    if (
      request.type !== "interaction.requested" ||
      request.key !== step.key + "/review" ||
      !request.interaction ||
      requests.has(request.interaction)
    ) {
      issues.push("Expected a unique approval request");
      break;
    }
    requests.add(request.interaction);
    step.request = request;
    cursor++;
    const answer = cleanup[cursor];
    if (!answer) break;
    if (
      answer.type !== "interaction.answered" ||
      answer.key !== request.key ||
      answer.interaction !== request.interaction ||
      !["approve", "reject"].includes(answer.decision)
    ) {
      issues.push("Approval decision unverified");
      break;
    }
    step.answer = answer;
    cursor++;
    if (answer.decision === "reject") {
      step.end = answer;
      continue;
    }
    const resumed = activity(step, step.key + "/resume", 1);
    if (!resumed) break;
    step.end = resumed;
    step.ok = resumed.type === "activity.completed" && resumed.passed !== false;
  }
  if (cursor < cleanup.length)
    issues.push("Unexpected cleanup at #" + cleanup[cursor].seq);
  const waiting = plan.find((s) => s.request && !s.answer);
  const pending =
    live && run.status === "waiting_user" && !issues.length && waiting
      ? waiting.request.interaction
      : null;
  const done = plan.filter((s) => s.ok).length;
  const status = issues.length
    ? "Review rollback"
    : pending
      ? "Operator decision needed"
      : live && plan.some((s) => !s.end)
        ? "Rolling back"
        : plan.some((s) => s.end && !s.ok)
          ? "Cleanup failed"
          : done === plan.length
            ? plan.length
              ? "Rollback complete"
              : "Nothing to undo"
            : "Rollback incomplete";
  return {
    plan,
    pending,
    runId: run.id,
    done,
    status,
    issues: [...new Set(issues)],
    trigger: failed ? trigger : null,
    live,
  };
}
