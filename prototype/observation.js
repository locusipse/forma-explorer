import { replayMachine } from "./conformance.js";
import { compensable, rollback } from "./rollback.js";
function eventsOf(history) {
  return history.map((e) => ({
    seq: e.sequence,
    id: e.id,
    type: e.type,
    at: e.at,
    key: e.command_key ?? undefined,
    ...(e.type === "activity.completed" && e.payload?.result?.passed === false
      ? { passed: false }
      : {}),
    ...(e.command_key?.startsWith("rollback/") &&
    e.payload?.interaction_type === "approval" &&
    ["interaction.requested", "interaction.answered"].includes(e.type)
      ? { interaction: e.payload.interaction_id }
      : {}),
    activity: e.activity_id ?? undefined,
    attempt: e.payload?.attempt_id ?? undefined,
    retryAt:
      e.type === "activity.retry_scheduled" ? e.payload?.retry_at : undefined,
    ...(e.type === "children.requested"
      ? {
          count: e.payload?.item_count,
          concurrency: e.payload?.concurrency,
          policy: e.payload?.on_failure,
        }
      : {}),
    ...(e.type === "children.resolved"
      ? {
          count: e.payload?.total,
          succeeded: e.payload?.succeeded,
          trigger: e.payload?.triggered_by,
          skipped: e.payload?.skipped,
        }
      : {}),
    durationMs:
      e.type === "timer.scheduled" ? e.payload?.duration_ms : undefined,
  }));
}
// A trace is distinct from its authored baseline. Preserve the complete event
// index, but never carry a workflow input, result or arbitrary payload to the UI.
export function extract(run, history, mapping, children = []) {
  const workflow = history[0]?.payload?.workflow;
  if (!workflow || run.definition_id !== workflow.id)
    throw Error("Run definition does not match its history.");
  const { id, name, version, source_sha256 } = workflow;
  const data = {
    format: "centurion-observation",
    version: 1,
    mapping,
    run: {
      id: run.id,
      status: run.status,
      last: run.last_event_sequence,
      workflow: { id, name, version, source_sha256 },
    },
    events: eventsOf(history),
    children: children.map(({ run: r, history: h }) => {
      const start = h[0]?.payload;
      return {
        id: r.id,
        definitionId: r.definition_id,
        status: r.status,
        last: r.last_event_sequence,
        parent: start?.parent_run_id,
        group: start?.command_key,
        item: start?.item_key,
        events: eventsOf(h),
      };
    }),
  };
  validate(data);
  return data;
}
const text = (v) => typeof v === "string" && v.trim() !== "";
export function validate(data) {
  if (data?.format !== "centurion-observation" || data.version !== 1)
    throw Error("Select a Centurion observation v1 file.");
  const { mapping: m, run, events } = data;
  if (
    ![
      m?.graph,
      m?.product,
      m?.workflow?.name,
      run?.id,
      run?.workflow?.id,
    ].every(text) ||
    (!text(m.stateMachine?.owner) &&
      (!text(m.feature) ||
        !text(m.scenario) ||
        !Array.isArray(m.bindings) ||
        !m.bindings.length))
  )
    throw Error("Missing run or scenario mapping.");
  if (
    !/^[a-f0-9]{64}$/.test(m.workflow.source_sha256) ||
    !Number.isSafeInteger(m.workflow.version) ||
    ["name", "version", "source_sha256"].some(
      (k) => m.workflow[k] !== run.workflow[k],
    )
  )
    throw Error("Workflow source or version differs from the mapping.");
  checkHistory(run, events);
  const ids = new Set([run.id]),
    items = new Set();
  for (const c of data.children ?? []) {
    const key = JSON.stringify([c.parent, c.group, c.item]);
    if (
      ![c.id, c.item, c.group].every(text) ||
      ids.has(c.id) ||
      !text(c.parent) ||
      items.has(key)
    )
      throw Error("Invalid or repeated child run.");
    ids.add(c.id);
    items.add(key);
    checkHistory(c, c.events);
  }
  const parents = new Map((data.children ?? []).map((c) => [c.id, c.parent]));
  const linked = new Set([run.id]);
  for (const id of parents.keys()) {
    const path = new Set();
    let current = id;
    while (!linked.has(current)) {
      if (path.has(current) || !parents.has(current))
        throw Error("Missing or cyclic child ancestry.");
      path.add(current);
      current = parents.get(current);
    }
    for (const key of path) linked.add(key);
  }
}
const terminal = ["completed", "failed", "cancelled", "nondeterministic"];
export const active = (run) =>
  [
    "pending",
    "running",
    "waiting_timer",
    "waiting_activity",
    "waiting_children",
    "waiting_retry",
    "waiting_user",
    "runnable",
    "paused",
    "suspended",
    "waiting_signal",
  ].includes(run.status);

function checkHistory(run, events) {
  if (
    !Array.isArray(events) ||
    events.length !== run.last ||
    events[0]?.type !== "workflow.started" ||
    (!active(run) && !terminal.includes(run.status)) ||
    events
      .slice(0, -1)
      .some((e) => terminal.some((t) => e?.type === "workflow." + t)) ||
    (active(run)
      ? terminal.some((t) => events.at(-1)?.type === "workflow." + t)
      : events.at(-1)?.type !== "workflow." + run.status)
  )
    throw Error("Expected contiguous history through the current run cursor.");
  const seen = new Set();
  for (const [i, e] of events.entries()) {
    if (
      [e?.key, e?.activity, e?.attempt].some(
        (v) => v !== undefined && !text(v),
      ) ||
      (e?.durationMs !== undefined &&
        (!Number.isSafeInteger(e.durationMs) || e.durationMs < 0)) ||
      (e?.retryAt !== undefined &&
        (!text(e.retryAt) || !Number.isFinite(Date.parse(e.retryAt)))) ||
      (e?.interaction !== undefined &&
        (!text(e.interaction) ||
          !["interaction.requested", "interaction.answered"].includes(
            e.type,
          ))) ||
      (e?.decision !== undefined &&
        (!e.interaction ||
          e.type !== "interaction.answered" ||
          !["approve", "reject"].includes(e.decision))) ||
      (e?.passed !== undefined && e.passed !== false) ||
      e?.seq !== i + 1 ||
      !text(e.id) ||
      seen.has(e.id) ||
      !text(e.type) ||
      !text(e.at) ||
      !Number.isFinite(Date.parse(e.at))
    )
      throw Error(
        "Missing, repeated or invalid event at position " + (i + 1) + ".",
      );
    seen.add(e.id);
  }
}
const incidental = new Set([
  "workflow.started",
  "workflow.status_changed",
  "workflow.running",
  "workflow.completed",
]);
export function compare(g, sheet, data) {
  validate(data);
  const { mapping: m, run, events } = data;
  if (m.graph !== g.revision || m.product !== g.ref)
    throw Error("This observation is mapped to another graph revision.");
  if (sheet.machine) {
    if (m.stateMachine?.owner !== sheet.node.id)
      throw Error("This run is not mapped to the selected state machine.");
    return compareFamily(g, sheet.value, data);
  }
  if (!Array.isArray(m.bindings) || !m.bindings.length)
    throw Error("No sequence mapping for this observation.");
  if (sheet.node.id !== m.feature || sheet.value.id !== m.scenario)
    throw Error("This observation belongs to another scenario.");
  const messages = sheet.value.messages;
  const enabled = compensable(messages);
  const cleanup = enabled
    ? events.filter((e) => e.key?.startsWith("rollback/"))
    : [];
  const forward = cleanup.length
    ? events.filter((e) => !e.key?.startsWith("rollback/"))
    : events;
  const result =
    sheet.value.parallel ||
    messages.some((m) => ["parallel", "alt", "loop"].includes(m.kind))
      ? structured({ ...data, events: forward }, sheet.value)
      : linear(run, forward, messages, m.bindings);
  if (enabled) {
    result.rollback = rollback(result, forward, cleanup, run, active(run));
    if (cleanup.length) result.ok = false;
  }
  return result;
}
// A recovery completes the original exchange, but keeps its own event and
// activity identity in the evidence. Never infer attempts from elapsed time.
function retryTrace(run, events, b) {
  const { maxAttempts, recovery } = b.call.retry;
  const primary = [],
    backup = [];
  const trace = { primary, backup, recovery, maxAttempts, key: b.key };
  const invalid = () => ({
    ...trace,
    reply: undefined,
    status: "Invalid retry history",
  });
  const ids = new Set();
  let start,
    fallback,
    exhausted = false,
    done = false;
  for (const e of events) {
    if (e.key !== b.key && !(recovery && e.key === b.recoveryKey)) continue;
    const isBackup = e.key !== b.key;
    const schedule = isBackup ? fallback : start;
    if (done || exhausted !== isBackup || !text(e.activity)) return invalid();
    if (!schedule) {
      if (e.type !== "activity.scheduled" || e.activity === start?.activity)
        return invalid();
      if (isBackup) fallback = e;
      else start = e;
      continue;
    }
    if (e.activity !== schedule.activity) return invalid();
    if (e.type === "activity.cancelled") {
      done = true;
      trace.status = "Cancelled";
      continue;
    }
    if (!text(e.attempt) || ids.has(e.attempt)) return invalid();
    ids.add(e.attempt);
    (isBackup ? backup : primary).push(e);
    if (e.type === "activity.retry_scheduled") {
      if (isBackup || primary.length >= maxAttempts)
        return { ...trace, status: "Retry limit exceeded" };
    } else if (e.type === "activity.completed") {
      if (e.passed === false)
        return {
          ...trace,
          status: isBackup ? "Recovery failed" : "Check failed",
          start,
          fallback,
        };
      trace.reply = e;
      trace.status = isBackup
        ? "Recovered"
        : primary.length > 1
          ? "Retry succeeded"
          : "Matched";
      done = true;
    } else if (e.type === "activity.failed") {
      exhausted = true;
      trace.status = isBackup
        ? "Recovery failed"
        : primary.length === maxAttempts
          ? "Attempts exhausted"
          : "Failed before retry limit";
      done = isBackup || primary.length !== maxAttempts || !recovery;
    } else return invalid();
  }
  if (!done && start) {
    if (run.status === "cancelled") trace.status = "Cancelled";
    else if (active(run))
      trace.status = fallback
        ? "Recovery in progress"
        : exhausted
          ? "Awaiting recovery"
          : primary.length
            ? "Retry scheduled"
            : "In progress";
    else trace.status ??= "Incomplete history";
  }
  return { ...trace, start, fallback };
}
function linear(run, events, messages, rules) {
  const byId = new Map(messages.map((v) => [v.id, v]));
  const replies = new Map(
    messages.filter((v) => v.kind === "reply").map((v) => [v.replyTo, v]),
  );
  const bindings = new Map(),
    calls = new Set();
  for (const b of rules) {
    const k = b.type + ":" + b.key;
    const call = byId.get(b.call);
    if (
      call?.kind !== "call" ||
      calls.has(b.call) ||
      !text(b.key) ||
      !["timer", "activity"].includes(b.type) ||
      bindings.has(k)
    )
      throw Error("Ambiguous or unknown call mapping.");
    if (
      b.type === "timer" &&
      (!Number.isSafeInteger(b.durationMs) || b.durationMs < 0)
    )
      throw Error("A timer mapping needs an expected duration.");
    calls.add(b.call);
    bindings.set(k, {
      ...b,
      call,
      reply: replies.get(b.call),
    });
  }
  const policies = [],
    recoveryEvents = new Map();
  const keys = new Set(rules.map((r) => r.key));
  for (const b of bindings.values()) {
    if (!b.call.retry && b.recoveryKey === undefined) continue;
    if (
      !b.call.retry ||
      b.type !== "activity" ||
      !Number.isSafeInteger(b.call.retry.maxAttempts) ||
      b.call.retry.maxAttempts < 2 ||
      (b.call.retry.recovery
        ? !text(b.recoveryKey) || keys.has(b.recoveryKey)
        : b.recoveryKey !== undefined)
    )
      throw Error(
        "Expected an activity and distinct recovery key matching the authored retry policy.",
      );
    if (b.recoveryKey) keys.add(b.recoveryKey);
    const policy = retryTrace(run, events, b);
    policies.push(policy);
    b.policy = policy;
    if (policy.fallback && policy.reply) {
      recoveryEvents.set(policy.primary.at(-1), b);
      recoveryEvents.set(policy.fallback, b);
      recoveryEvents.set(policy.reply, b);
    }
  }
  const attempts = new Set(),
    retries = [],
    observed = [],
    other = [],
    open = new Map(),
    used = new Set();
  for (const e of events) {
    if (incidental.has(e.type)) continue;
    const [family, action] = e.type.split(".");
    const recovery = recoveryEvents.get(e);
    if (recovery && e !== recovery.policy.reply) continue;
    const key = family + ":" + (recovery?.key ?? e.key),
      b = bindings.get(key);
    if (!b || !b.reply || e.type !== family + "." + action) {
      other.push(e);
      continue;
    }
    const start = open.get(key);
    if (
      action === "scheduled" &&
      !used.has(key) &&
      (family !== "activity" || text(e.activity))
    ) {
      open.set(key, e);
      used.add(key);
      observed.push({
        event: e,
        message: b.call,
        wrongDuration: family === "timer" && e.durationMs !== b.durationMs,
      });
    } else if (
      start &&
      family === "activity" &&
      e.activity === start.activity &&
      action === "retry_scheduled" &&
      text(e.attempt) &&
      !attempts.has(e.attempt)
    ) {
      attempts.add(e.attempt);
      retries.push(e);
    } else if (
      start &&
      e.passed !== false &&
      (!b.policy || b.policy.reply === e) &&
      action === (family === "timer" ? "fired" : "completed") &&
      (family !== "activity" ||
        ((recovery || e.activity === start.activity) &&
          !attempts.has(e.attempt)))
    ) {
      if (e.attempt) attempts.add(e.attempt);
      open.delete(key);
      observed.push({
        event: e,
        message: b.reply,
        elapsed: Date.parse(e.at) - Date.parse(start.at),
      });
    } else other.push(e);
  }
  const aligned = observed.map((o, i) => ({
    ...o,
    match: messages[i]?.id === o.message.id && !o.wrongDuration,
  }));
  const matched = aligned.filter((o) => o.match).length;
  const ok =
    run.status === "completed" &&
    matched === messages.length &&
    observed.length === messages.length &&
    !other.length;
  return { policies, messages, observed: aligned, matched, ok, other, retries };
}

// Every fan-out has its own item namespace. Authored call IDs set presentation
// order. Older graphs can still carry runtime-only nested expectations.
function structured(
  { mapping, events, children = [], run },
  { messages, parallel },
) {
  const byParent = new Map(),
    byGroup = new Map();
  for (const child of children) {
    if (!byParent.has(child.parent)) byParent.set(child.parent, []);
    byParent.get(child.parent).push(child);
    if (!byGroup.has(child.parent)) byGroup.set(child.parent, new Map());
    const groups = byGroup.get(child.parent);
    if (!groups.has(child.group)) groups.set(child.group, new Map());
    groups.get(child.group).set(child.item, child);
  }
  function group(parent, key, rules, authored, depth, scope) {
    if (
      depth > 32 ||
      !text(key) ||
      !Array.isArray(rules) ||
      rules.length < 2 ||
      new Set(rules.map((r) => r.item)).size !== rules.length ||
      rules.some(
        (r) => !text(r.item) || (r.type !== "sequence" && !text(r.key)),
      )
    )
      throw Error("Each parallel call needs a unique child item.");
    let pairs;
    if (authored) {
      pairs = authored
        .filter((v) => v.kind === "call")
        .map((call) => [call, authored.find((v) => v.replyTo === call.id)]);
      const bindings = new Map(rules.map((r) => [r.call, r]));
      if (
        pairs.length !== rules.length ||
        pairs.some(([call, reply]) => !reply || !bindings.has(call.id))
      )
        throw Error("Missing or unknown call mapping in group " + key + ".");
      rules = pairs.map(([call]) => bindings.get(call.id));
    }
    const family = byParent.get(parent?.id) ?? [];
    const items = byGroup.get(parent?.id)?.get(key);
    const childCount = scope ? (items?.size ?? 0) : family.length;
    const branches = rules.map((rule, i) => {
      const child = items?.get(rule.item);
      const pair = pairs?.[i] ?? [
        { kind: "call", id: rule.item },
        { kind: "reply", id: "reply:" + rule.item, replyTo: rule.item },
      ];
      if (
        (pair[0].retry || rule.recoveryKey !== undefined) &&
        rule.type !== "activity"
      )
        throw Error("Expected an activity mapping for retry.");
      if (pair[0].sequence || rule.type === "sequence") {
        if (!pair[0].sequence || rule.type !== "sequence")
          throw Error("Expected matching sequence for " + pair[0].id + ".");
        const ordered = order(
          child,
          rule.bindings,
          pair[0].sequence.messages,
          depth + 1,
        );
        return {
          rule,
          child,
          messages: pair,
          ordered,
          ok: ordered.ok,
          retries: [],
          observed: [],
          other: [],
        };
      }
      const fanOut = pair[0].fanOut;
      if (fanOut && rule.type !== "group")
        throw Error("Expected a group mapping for " + pair[0].id + ".");
      if (rule.type === "group") {
        const nested = group(
          child,
          rule.key,
          rule.bindings,
          fanOut?.messages,
          depth + 1,
        );
        return {
          rule,
          child,
          messages: pair,
          nested,
          ok: nested.ok,
          retries: [],
          observed: [],
          other: [],
        };
      }
      const result = linear(child ?? {}, child?.events ?? [], pair, [
        { ...rule, call: pair[0].id },
      ]);
      return {
        ...result,
        ok: result.ok && !byParent.has(child?.id),
        child,
        rule,
      };
    });
    const other = (scope ?? parent?.events ?? []).filter(
      (e) => !incidental.has(e.type),
    );
    const [start, end] = other;
    const settled =
      other.length === 2 &&
      start.type === "children.requested" &&
      end.type === "children.resolved" &&
      start.key === key &&
      end.key === key &&
      Number.isInteger(start.concurrency) &&
      start.concurrency > 1 &&
      end.succeeded ===
        branches.filter((b) => b.child?.status === "completed").length &&
      branches.every((b) => b.child && !active(b.child)) &&
      [start.count, end.count, childCount].every((n) => n === branches.length);
    const joined = settled && end.succeeded === branches.length;
    const matched = branches.filter((b) => b.ok).length;
    return {
      branches,
      matched,
      joined,
      settled,
      ok:
        joined &&
        (scope !== undefined || parent?.status === "completed") &&
        matched === branches.length,
    };
  }
  // Command paths carry the case ID or one-based iteration. Never execute
  // authored guard text or infer a path from the workflow input.
  function traceControl(parent, call, rule, local, prefix, depth, advanced) {
    const keys = local.map((e) => e.key.slice(prefix.length).split("/")[0]);
    // Partition once so each iteration only scans its own events.
    const buckets = new Map();
    local.forEach((e, i) => {
      if (!buckets.has(keys[i])) buckets.set(keys[i], []);
      buckets.get(keys[i]).push(e);
    });
    const children = (byParent.get(parent?.id) ?? []).filter((c) =>
      c.group.startsWith(prefix),
    );
    const childKeys = children.map(
      (c) => c.group.slice(prefix.length).split("/")[0],
    );
    if (call.kind === "alt") {
      const cases = call.choice.cases;
      if (!Array.isArray(rule.cases) || rule.cases.length !== cases.length)
        throw Error("Expected one mapping per alternative.");
      const paths = cases.map((c) => {
        const binding = rule.cases.find((b) => b.id === c.id);
        if (!binding) throw Error("Missing case mapping for " + c.id + ".");
        const taken = keys.includes(c.id);
        const result = order(
          parent,
          binding.bindings,
          c.messages,
          depth + 1,
          prefix + c.id + "/",
          advanced,
          buckets.get(c.id) ?? [],
        );
        return { id: c.id, guard: c.guard, taken, result };
      });
      const selected = paths.filter((p) => p.taken);
      const issue = [...keys, ...childKeys].some(
        (id) => !selected.some((c) => c.id === id),
      )
        ? "Unknown path"
        : selected.length > 1
          ? "Multiple paths"
          : !selected.length && advanced
            ? "Missing path"
            : "";
      return {
        paths,
        issue,
        ok: !issue && selected.length === 1 && selected[0].result.ok,
      };
    }
    const { min, max, messages } = call.loop;
    const ids = [...buckets.keys()];
    const ordered =
      ids.every((id, i) => id === String(i + 1)) &&
      keys.every((id, i) => !i || Number(id) >= Number(keys[i - 1])) &&
      childKeys.every((id) => buckets.has(id));
    const issue = !ordered
      ? "Iteration order differs"
      : ids.length > max
        ? "Above maximum"
        : advanced && ids.length < min
          ? "Below minimum"
          : "";
    // Check the binding once even when the loop is skipped. Only expand
    // observed iterations, never the authored upper bound.
    if (!ids.length)
      order(
        parent,
        rule.bindings,
        messages,
        depth + 1,
        prefix + "1/",
        advanced,
        [],
      );
    const iterations = ordered
      ? ids.map((id, i) =>
          order(
            parent,
            rule.bindings,
            messages,
            depth + 1,
            prefix + id + "/",
            advanced || i + 1 < ids.length,
            buckets.get(id),
          ),
        )
      : [];
    return {
      iterations,
      issue:
        issue ||
        (iterations.some((r, i) => !r.ok && i < iterations.length - 1)
          ? "Iteration advanced before completion"
          : ""),
      min,
      max,
      ok: advanced && !issue && iterations.every((r) => r.ok),
    };
  }
  // Use the local run cursor to check barriers. Sibling event numbers and
  // wall clocks cannot establish order across different histories.
  function order(
    parent,
    rules,
    authored,
    depth,
    prefix = "",
    closed = parent?.status === "completed",
    scopedEvents,
  ) {
    const calls = authored.filter((m) => m.kind !== "reply");
    if (depth > 32 || !Array.isArray(rules) || rules.length !== calls.length)
      throw Error("Expected unique commands for each ordered step.");
    const keys = new Set();
    for (const r of rules) {
      if (keys.has(r.key))
        throw Error("Expected unique commands for each ordered step.");
      keys.add(r.key);
      if (r.recoveryKey === undefined) continue;
      if (
        !text(r.recoveryKey) ||
        r.type !== "activity" ||
        keys.has(r.recoveryKey)
      )
        throw Error("Expected a distinct recovery key for an activity.");
      keys.add(r.recoveryKey);
    }
    const events =
      scopedEvents ??
      (parent?.events ?? []).filter(
        (e) =>
          (!prefix || e.key?.startsWith(prefix)) &&
          !incidental.has(e.type) &&
          ![
            "workflow.failed",
            "workflow.cancel_requested",
            "workflow.cancelled",
          ].includes(e.type),
      );
    const groupKeys = new Set(),
      subtrees = [];
    for (const r of rules) {
      if (
        ["alt", "loop"].includes(r.type) &&
        rules.some(
          (other) =>
            other !== r &&
            (other.key?.startsWith(r.key + "/") ||
              other.recoveryKey?.startsWith(r.key + "/")),
        )
      )
        throw Error("Overlapping control keys.");
    }
    let cursor = 0,
      ready = true;
    const steps = calls.map((call) => {
      const rule = rules.find((r) => r.call === call.id);
      const fork = call.kind === "parallel";
      const control = ["alt", "loop"].includes(call.kind);
      if (control && rule?.type !== call.kind)
        throw Error("Expected " + call.kind + " mapping for " + call.id + ".");
      if (!rule || !text(rule.key) || fork !== (rule.type === "group"))
        throw Error(
          "Missing or incompatible ordered mapping for " + call.id + ".",
        );
      const key = prefix + rule.key;
      const recoveryKey = rule.recoveryKey
        ? prefix + rule.recoveryKey
        : undefined;
      const local = events.filter((e) =>
        control
          ? e.key?.startsWith(key + "/")
          : e.key === key || (recoveryKey && e.key === recoveryKey),
      );
      const inOrder = local.every((e, i) => events[cursor + i] === e);
      cursor += local.length;
      const pair =
        fork || control
          ? [call]
          : [call, authored.find((r) => r.replyTo === call.id)];
      let nested,
        matched = false,
        retries = [];
      let path, policy;
      if (control) {
        subtrees.push(key + "/");
        const advanced = closed || cursor < events.length;
        path = traceControl(
          parent,
          call,
          rule,
          local,
          key + "/",
          depth,
          advanced,
        );
        matched = path.ok;
      } else if (fork) {
        groupKeys.add(key);
        nested = group(
          parent,
          key,
          rule.bindings,
          call.fanOut.messages,
          depth + 1,
          local,
        );
        matched = nested.ok;
      } else {
        const result = linear(parent ?? {}, local, pair, [
          { ...rule, key, recoveryKey },
        ]);
        policy = result.policies[0];
        matched = result.matched === 2 && !result.other.length;
        retries = result.retries;
      }
      const ok = ready && inOrder && matched;
      const violated = local.length > 0 && (!ready || !inOrder);
      const pending = active(parent ?? run);
      const status =
        policy?.status && !violated && (!policy.reply || ok)
          ? policy.status
          : ok
            ? "Matched"
            : violated
              ? "Order differs"
              : path?.issue
                ? path.issue
                : !local.length
                  ? pending
                    ? "Waiting"
                    : "Not reached"
                  : parent?.status === "cancelled"
                    ? "Cancelled"
                    : parent?.status === "failed"
                      ? "Failed"
                      : pending &&
                          (control || local.length === 1 + retries.length)
                        ? "In progress"
                        : "Review";
      ready = ok;
      return { rule, pair, local, nested, ok, status, retries, path, policy };
    });
    const extra =
      events.length !== cursor ||
      (byParent.get(parent?.id) ?? []).some(
        (c) =>
          c.group.startsWith(prefix) &&
          !groupKeys.has(c.group) &&
          !subtrees.some((k) => c.group.startsWith(k)),
      );
    return {
      steps,
      extra,
      matched: steps.filter((s) => s.ok).length,
      ok: ready && !extra && (prefix !== "" || parent?.status === "completed"),
    };
  }
  if (!parallel)
    return order({ ...run, events }, mapping.bindings, messages, 0);
  return group(
    { ...run, events },
    mapping.group,
    mapping.bindings,
    messages,
    0,
  );
}

// Only parent-local request and join events establish branch boundaries.
// Sibling clocks and sequence numbers are never compared.
function compareFamily(g, machine, data) {
  const { run, events, mapping, children = [] } = data;
  const root = replayMachine(
    machine,
    mapping.stateMachine,
    events,
    active(run),
  );
  const branches = [],
    problems = [];
  const descendants = new Map();
  for (const child of children) {
    if (!descendants.has(child.parent)) descendants.set(child.parent, []);
    descendants.get(child.parent).push(child);
  }
  function visit(parent, stream, binding, path) {
    if (binding.groups === undefined) return;
    if (!Array.isArray(binding.groups)) throw Error("Invalid child groups.");
    const direct = descendants.get(parent.id) ?? [];
    const groups = new Set();
    for (const group of binding.groups) {
      if (
        !text(group?.key) ||
        groups.has(group.key) ||
        !Array.isArray(group.branches) ||
        !group.branches.length ||
        (group.parallel !== undefined && typeof group.parallel !== "boolean")
      )
        throw Error("Invalid or repeated child group.");
      groups.add(group.key);
      const prefix = [...path, group.key];
      const report = (issue) => problems.push({ path: prefix, issue });
      const members = direct.filter((c) => c.group === group.key);
      const requests = stream.filter(
        (e) => e.type === "children.requested" && e.key === group.key,
      );
      const joins = stream.filter(
        (e) => e.type === "children.resolved" && e.key === group.key,
      );
      const [start] = requests,
        [end] = joins;
      const seen = !!(start || end || members.length);
      const waiting = active(parent) && !end;
      const cancelled =
        parent.status === "cancelled" &&
        stream.some(
          (e) =>
            e.type === "workflow.cancel_requested" &&
            e.seq > start?.seq &&
            e.seq < parent.last,
        );
      const trigger =
        start?.policy === "fail_fast" && text(end?.trigger)
          ? members.find((c) => c.item === end.trigger && c.status === "failed")
          : undefined;
      const stopped = members.filter((c) => c.status === "cancelled").length;
      const interruptedGroup =
        trigger &&
        Number.isSafeInteger(end.skipped) &&
        end.skipped === stopped &&
        stopped > 0;
      if (seen) {
        if (trigger && stopped && !interruptedGroup)
          report("Ambiguous sibling interruption");
        if (end?.trigger && !trigger) report("Inconsistent failure trigger");
        if (cancelled && !end && members.some(active))
          report("Child still active after cancellation");
        if (
          requests.length !== 1 ||
          start?.count !== group.branches.length ||
          (group.parallel &&
            !(
              Number.isSafeInteger(start?.concurrency) && start.concurrency > 1
            ))
        )
          report("Unexpected child request");
        if (
          joins.length > 1 ||
          (!waiting && !end && !cancelled) ||
          (end &&
            (end.seq <= start?.seq ||
              end.count !== start?.count ||
              end.count !== members.length ||
              members.some(active) ||
              end.succeeded !==
                members.filter((c) => c.status === "completed").length))
        )
          report("Inconsistent child join");
      }
      const items = new Set();
      for (const branch of group.branches) {
        const value = g.byId.get(branch.owner)?.diagrams?.stateMachine;
        if (
          !value ||
          !text(branch.item) ||
          !text(branch.definitionId) ||
          items.has(branch.item)
        )
          throw Error("Invalid branch mapping or missing child state machine.");
        items.add(branch.item);
        const child = members.find((c) => c.item === branch.item);
        const where = [...prefix, branch.item];
        if (!child) {
          if (seen && !waiting)
            problems.push({ path: where, issue: "Missing child history" });
          continue;
        }
        if (child.definitionId !== branch.definitionId) {
          problems.push({ path: where, issue: "Child definition mismatch" });
          continue;
        }
        const requested = child.events.some(
          (e) => e.type === "workflow.cancel_requested",
        );
        const interrupted =
          interruptedGroup && child.status === "cancelled" && requested;
        const reason = interrupted
          ? "Interrupted after " + trigger.item + " failed"
          : child.status === "cancelled" && cancelled
            ? "Cancelled with parent"
            : child.status === "cancelled"
              ? "Cancelled"
              : child.status === "completed" && cancelled
                ? "Completed before cancellation"
                : null;
        if (child.status === "cancelled" && !requested)
          problems.push({ path: where, issue: "Missing cancellation request" });
        const model = replayMachine(
          value,
          branch,
          child.events,
          active(child),
          !!interrupted,
        );
        branches.push({
          path: where,
          owner: branch.owner,
          child,
          model,
          reason,
        });
        visit(child, child.events, branch, where);
      }
      for (const c of members)
        if (!items.has(c.item))
          problems.push({
            path: [...prefix, c.item],
            issue: "Unexpected branch",
          });
    }
    for (const c of direct)
      if (!groups.has(c.group))
        problems.push({
          path: [...path, c.group, c.item],
          issue: "Unexpected child group",
        });
  }
  visit(run, events, mapping.stateMachine, []);
  return {
    ...root,
    branches,
    problems,
    findings: [
      ...root.issues,
      ...problems,
      ...branches.flatMap((b) => b.model.issues),
    ],
  };
}
