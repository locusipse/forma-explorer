// A trace is distinct from its authored baseline. Preserve the complete event
// index, but never carry a workflow input, result or arbitrary payload to the UI.
export function extract(run, history, mapping) {
  const workflow = history[0]?.payload?.workflow;
  if (!workflow || run.definition_id !== workflow.id)
    throw Error("Run definition does not match its history.");
  const { id, name, version, source_sha256 } = workflow;
  const events = history.map((e) => ({
    seq: e.sequence,
    id: e.id,
    type: e.type,
    at: e.at,
    key: e.command_key ?? undefined,
    activity: e.activity_id ?? undefined,
    attempt: e.payload?.attempt_id ?? undefined,
    durationMs:
      e.type === "timer.scheduled" ? e.payload?.duration_ms : undefined,
  }));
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
    events,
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
  if (
    !Array.isArray(events) ||
    events.length !== run.last ||
    events[0]?.type !== "workflow.started" ||
    events.at(-1)?.type !== "workflow." + run.status ||
    !["completed", "failed", "cancelled", "nondeterministic"].includes(
      run.status,
    )
  )
    throw Error("A complete, settled history is required.");
  const seen = new Set();
  for (const [i, e] of events.entries()) {
    if (
      [e?.key, e?.activity, e?.attempt].some(
        (v) => v !== undefined && !text(v),
      ) ||
      (e?.durationMs !== undefined &&
        (!Number.isSafeInteger(e.durationMs) || e.durationMs < 0)) ||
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
  const byId = new Map(messages.map((v) => [v.id, v]));
  const replies = new Map(
    messages.filter((v) => v.kind === "reply").map((v) => [v.replyTo, v]),
  );
  const bindings = new Map(),
    calls = new Set();
  for (const b of m.bindings) {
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
  const observed = [],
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
      action === (family === "timer" ? "fired" : "completed") &&
      (family !== "activity" || e.activity === start.activity)
    ) {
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
  return { messages, observed: aligned, matched, ok, other };
}
