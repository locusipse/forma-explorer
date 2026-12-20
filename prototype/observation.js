function eventsOf(history) {
  return history.map((e) => ({
    seq: e.sequence,
    id: e.id,
    type: e.type,
    at: e.at,
    key: e.command_key ?? undefined,
    activity: e.activity_id ?? undefined,
    attempt: e.payload?.attempt_id ?? undefined,
    retryAt:
      e.type === "activity.retry_scheduled" ? e.payload?.retry_at : undefined,
    ...(e.type === "children.requested"
      ? { count: e.payload?.item_count, concurrency: e.payload?.concurrency }
      : {}),
    ...(e.type === "children.resolved"
      ? { count: e.payload?.total, succeeded: e.payload?.succeeded }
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
      m?.feature,
      m?.scenario,
      m?.workflow?.name,
      run?.id,
      run?.workflow?.id,
    ].every(text) ||
    !Array.isArray(m.bindings) ||
    !m.bindings.length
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
  if (sheet.node.id !== m.feature || sheet.value.id !== m.scenario)
    throw Error("This observation belongs to another scenario.");
  const messages = sheet.value.messages;
  if (sheet.value.parallel) return parallel(data, messages);
  return linear(run, events, messages, m.bindings);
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
  const attempts = new Set(),
    retries = [],
    observed = [],
    other = [],
    open = new Map(),
    used = new Set();
  for (const e of events) {
    if (incidental.has(e.type)) continue;
    const [family, action] = e.type.split(".");
    const key = family + ":" + e.key,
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
      action === (family === "timer" ? "fired" : "completed") &&
      (family !== "activity" ||
        (e.activity === start.activity && !attempts.has(e.attempt)))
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
  return { messages, observed: aligned, matched, ok, other, retries };
}

// Every fan-out has its own item namespace. Authored call IDs set presentation
// order. Older graphs can still carry runtime-only nested expectations.
function parallel({ mapping, events, children = [], run }, messages) {
  const byParent = new Map();
  for (const child of children) {
    if (!byParent.has(child.parent)) byParent.set(child.parent, []);
    byParent.get(child.parent).push(child);
  }
  function group(parent, key, rules, authored, depth) {
    if (
      depth > 32 ||
      !text(key) ||
      !Array.isArray(rules) ||
      rules.length < 2 ||
      new Set(rules.map((r) => r.item)).size !== rules.length ||
      rules.some((r) => !text(r.item) || !text(r.key))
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
    const direct = byParent.get(parent?.id) ?? [];
    const branches = rules.map((rule, i) => {
      const child = direct.find((c) => c.group === key && c.item === rule.item);
      const pair = pairs?.[i] ?? [
        { kind: "call", id: rule.item },
        { kind: "reply", id: "reply:" + rule.item, replyTo: rule.item },
      ];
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
    const other = (parent?.events ?? []).filter((e) => !incidental.has(e.type));
    const [start, end] = other;
    const joined =
      other.length === 2 &&
      start.type === "children.requested" &&
      end.type === "children.resolved" &&
      start.key === key &&
      end.key === key &&
      Number.isInteger(start.concurrency) &&
      start.concurrency > 1 &&
      [start.count, end.count, end.succeeded, direct.length].every(
        (n) => n === branches.length,
      );
    const matched = branches.filter((b) => b.ok).length;
    return {
      branches,
      matched,
      joined,
      ok:
        joined && parent?.status === "completed" && matched === branches.length,
    };
  }
  return group(
    { ...run, events },
    mapping.group,
    mapping.bindings,
    messages,
    0,
  );
}
