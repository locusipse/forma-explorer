import { esc } from "@locusipse/ui-framework";
import { sequence, orderedView } from "./authored.js";
import { active, compare } from "./observation.js";

const seconds = (ms) =>
  Number.isFinite(ms)
    ? (ms / 1000).toFixed(3).replace(/\.000$/, "") + " s"
    : "unknown duration";
function cleanupState(s, r) {
  if (s.ok)
    return s.resume
      ? "Resumed and undone"
      : s.outcomes.length > 1
        ? "Retry succeeded"
        : "Undone";
  if (s.answer?.decision === "reject") return "Declined";
  if (s.end) return s.resume ? "Manual retry failed" : "Failed";
  if (!r.live) return s.start ? "Interrupted" : "Missing";
  if (s.answer) return "Resuming";
  if (s.request) return "Awaiting decision";
  if (s.exhausted) return "Attempts exhausted";
  if (s.outcomes.length) return "Retry scheduled";
  return s.start ? "Running" : "Waiting";
}
function cleanupEvidence(s) {
  const parts = [];
  if (s.start) parts.push("#" + s.start.seq);
  for (const [i, e] of s.outcomes.entries()) {
    if (e === s.end && s.resume) continue;
    const kind =
      e.type === "activity.retry_scheduled"
        ? "retry scheduled"
        : e.type === "activity.failed" || e.passed === false
          ? "failed"
          : "completed";
    parts.push(
      "#" +
        e.seq +
        " " +
        (s.limit > 1 ? "Attempt " + (i + 1) + " · " : "") +
        kind,
    );
  }
  if (s.request) parts.push("#" + s.request.seq + " Approval requested");
  if (s.answer)
    parts.push(
      "#" +
        s.answer.seq +
        " " +
        (s.answer.decision === "approve" ? "Approved" : "Rejected"),
    );
  if (s.resume)
    parts.push(
      "#" + s.resume.seq + " Manual retry" + (s.end ? " → #" + s.end.seq : ""),
    );
  return parts.join(" → ");
}
function operatorReview(r) {
  if (!r.pending) return "";
  const ids = [r.runId, r.pending];
  if (!ids.every((id) => /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(id))) return "";
  const cmd = "node review-cleanup.mjs MAPPING " + ids.join(" ");
  return `<details class="cleanup-review" data-run="review-${esc(r.pending)}"><summary>Review cleanup in Centurion</summary>
 <p>Approve one more release, or reject to leave it outstanding and continue with the next step. Check the resource before retrying.</p>
 <p>From the prototype directory, set CENTURION_DATABASE to the source store and replace MAPPING with the trusted mapping file. Run one command.</p>
 <code>${esc(cmd)} approve</code><code>${esc(cmd)} reject</code></details>`;
}
export function rollbackView(r) {
  if (!r) return "";
  const reason = r.trigger
    ? (r.trigger.type === "children.resolved"
        ? r.trigger.succeeded + " of " + r.trigger.count + " branches succeeded"
        : "Activity failed") +
      " · " +
      esc(r.trigger.key) +
      " · #" +
      r.trigger.seq
    : "";
  const steps = r.plan
    .map((s, i) => {
      const state = cleanupState(s, r);
      const events = cleanupEvidence(s);
      return `<li><b>${i + 1} · ${esc(s.operation)}</b><span>${esc(s.path)}</span><small>${esc(events)}</small><strong class="${s.ok ? "matched" : s.end || !r.live ? "failed" : "progress"}">${state}</strong></li>`;
    })
    .join("");
  return `<section class="rollback"><header><b>${esc(r.status)}</b><span>${r.done} / ${r.plan.length} undone</span></header>
 <div>${reason}</div>${operatorReview(r)}${r.issues.map((i) => `<p class="review">${esc(i)}</p>`).join("")}
 ${steps ? `<ol>${steps}</ol><small>Expected cleanup order · Reverse registration, successful work only</small>` : ""}</section>`;
}
export function comparison(g, sheet, data) {
  const result = compare(g, sheet, data);
  if (result.steps) return mixed(g, sheet, data, result);
  if (result.branches) return fork(g, sheet, data, result);
  const { messages, observed, other, matched, ok, retries } = result;
  const { run, events } = data;
  const actual = observed.map((o) => {
    const { message: m, event: e } = o;
    return {
      ...m,
      caption:
        e.type === "timer.fired"
          ? "Fired · " + seconds(o.elapsed)
          : e.type === "timer.scheduled"
            ? e.key + " · " + seconds(e.durationMs)
            : e.type + " · " + e.key,
      number: "#" + e.seq,
      difference: !o.match,
    };
  });
  const actors = [...new Set(messages.flatMap((v) => [v.from, v.to]))];
  const column = (title, body) =>
    '<section class="trace-column"><h3>' +
    title +
    "</h3>" +
    body +
    "</section>";
  const byEvent = new Map(observed.map((o) => [o.event, o]));
  const unbound = new Set(other);
  const timeline = events
    .map((e) => {
      const o = byEvent.get(e);
      const result = o
        ? o.wrongDuration
          ? "Duration differs"
          : o.match
            ? "Matched"
            : "Order differs"
        : retries.includes(e)
          ? "Retry · " + esc(e.attempt)
          : unbound.has(e)
            ? "Unmapped"
            : "Context";
      return (
        "<tr><td>#" +
        e.seq +
        "</td><td>" +
        esc(e.type) +
        "</td><td>" +
        esc(e.key ?? "—") +
        "</td><td>" +
        esc(e.at) +
        "</td><td>" +
        result +
        "</td></tr>"
      );
    })
    .join("");
  const seen = new Set(observed.map((o) => o.message.id));
  const missing = messages.filter((m) => !seen.has(m.id));
  const notes = [
    missing.length && !active(run)
      ? "No observation for " + missing.map((m) => m.id).join(", ")
      : "",
    other.length
      ? other.length +
        (other.length === 1 ? " unmapped event" : " unmapped events")
      : "",
    observed.some((o) => o.wrongDuration)
      ? "Requested timer duration differs"
      : "",
    observed.some((o) => !o.match && !o.wrongDuration)
      ? "Message order differs"
      : "",
    run.status !== "completed" ? "Workflow " + run.status : "",
  ].filter(Boolean);
  return (
    '<div class="trace-comparison"><div class="trace-summary"><div><h2>' +
    esc(sheet.value.title) +
    "</h2><div>" +
    esc(run.workflow.name) +
    " · v" +
    run.workflow.version +
    " · " +
    esc(run.status) +
    " · " +
    seconds(Date.parse(events.at(-1).at) - Date.parse(events[0].at)) +
    '</div></div><strong class="' +
    (ok ? "matched" : "review") +
    '">' +
    matched +
    " / " +
    messages.length +
    " messages matched</strong></div>" +
    rollbackView(result.rollback) +
    (active(run)
      ? '<p class="progress">In progress · ' +
        esc(run.status.replaceAll("_", " ")) +
        "</p>"
      : "") +
    (notes.length
      ? '<p class="review">' + esc(notes.join(" · ")) + "</p>"
      : "") +
    result.policies
      .map((p) =>
        p.status
          ? "<b>" +
            esc(p.key) +
            " · " +
            esc(p.status) +
            "</b>" +
            attemptEvidence(p)
          : "",
      )
      .join("") +
    (retries.length
      ? '<p class="review">Retries · ' + retries.length + "</p>"
      : "") +
    '<div class="trace-pair">' +
    column("Authored · Forma", sequence(g, sheet.value, actors)) +
    column(
      "Observed · Centurion",
      actual.length
        ? sequence(g, { messages: actual }, actors)
        : "<p>No mapped events.</p>",
    ) +
    "</div>" +
    '<p class="trace-note">Observed arrows use mapped command keys. Event numbers follow the run history. Elapsed times come from event timestamps.</p>' +
    '<details class="trace-events" data-run="' +
    esc(run.id) +
    '"><summary>Run history · ' +
    events.length +
    " events</summary><p>Run <code>" +
    esc(run.id) +
    "</code></p><p>Workflow source <code>" +
    esc(run.workflow.source_sha256) +
    "</code></p><table><thead><tr><th>Event</th><th>Type</th><th>Command</th><th>Time (UTC)</th><th>Comparison</th></tr></thead><tbody>" +
    timeline +
    "</tbody></table></details></div>"
  );
}
export const comparisonStyles = `
.trace-comparison{container-type:inline-size;padding:20px clamp(12px,2vw,28px);color:#253750}
.trace-summary,.trace-pair{display:flex;gap:14px}
.trace-summary{justify-content:space-between;align-items:center;flex-wrap:wrap;color:var(--dim);font-size:13px;margin-bottom:18px}
.undo-policy{display:block;color:#765024;margin-top:6px;overflow-wrap:anywhere}
.rollback{border:1px solid #ded9f4;border-radius:12px;padding:14px;background:#f8f7ff;margin:12px 0;color:#4d5374;font-size:13px;overflow-wrap:anywhere}
.rollback header{display:flex;gap:6px;justify-content:space-between;flex-wrap:wrap;color:#473c86;margin-bottom:6px;font-size:14px}
.rollback ol{padding:0;display:grid;gap:6px;margin:10px 0}
.rollback li{display:grid;align-items:center;grid-template-columns:minmax(80px,1fr) 1.5fr 2.5fr auto;gap:8px;background:white;border-radius:8px;padding:8px 12px}
.cleanup-review{padding:10px;background:white;border-radius:8px;margin:10px 0}
.cleanup-review summary{cursor:pointer;font-weight:600}
.cleanup-review code{display:block;padding:8px;background:#f5f4ff;margin:6px 0;user-select:all;white-space:normal}
.rollback small{color:var(--dim)}
@media(max-width:720px){.rollback li{grid-template-columns:1fr minmax(0,auto)}.rollback li span{grid-row:2;grid-column:1/-1}.rollback li small{grid-row:3;grid-column:1/-1}.rollback li strong{grid-row:1;grid-column:2}}
.trace-summary h2{margin:0 0 5px;color:#233553;font-size:19px}
.trace-comparison .matched,.trace-comparison .review{padding:7px 11px;border-radius:8px;color:#136658;background:#dff5ec;font-size:13px}
.trace-comparison .review{background:#fff1d8;color:#89490a}
.trace-column{flex:1;min-width:0;overflow:auto;border-radius:12px;border:1px solid var(--line);background:white}
.trace-column h3{font-size:13px;margin:0;background:var(--pale);color:var(--accent);padding:12px 16px;border-bottom:1px solid var(--line)}
.trace-column+section h3{background:#edf9f7;color:#0a726a}
.trace-column .sequence{border:none;min-width:calc(var(--actors)*155px);padding:14px 0 0}
.trace-column .lifelines button{padding:9px 4px;font-size:12px}
.trace-column .timeline{padding:4px 0 24px}
.trace-column .message{min-height:58px;padding:8px 5px 6px;display:flex;align-items:flex-end;justify-content:center;font-size:12px}
.trace-column .message.difference{background:#fff1d8;color:#89490a}
.trace-column .diagram-key{display:none}
.trace-note{margin:9px 0}.trace-note,.trace-events{color:var(--dim);font-size:12px;line-height:1.6}
.trace-events{background:white;overflow:auto;border:1px solid var(--line);border-radius:9px;padding:9px 14px}
.trace-events summary{cursor:pointer;color:var(--accent);font-weight:600}
.trace-events table{width:100%;text-align:left;border-collapse:collapse;white-space:nowrap}
.trace-events td,.trace-events th{padding:6px 9px;border-bottom:1px solid var(--line)}

.fork .trace-pair,.fork .trace-events{margin-top:12px}
.tracks{font-size:13px;padding:15px 18px 4px;background:white;border:1px solid var(--line);border-radius:12px}
.track{display:grid;grid-template-columns:minmax(0,20%) 1fr 65px;align-items:center;gap:10px;margin:13px 0;font-variant-numeric:tabular-nums;text-align:right}
.track b{text-align:left;overflow-wrap:anywhere}
.track div:not(.runtime){position:relative;height:10px;background:#f0f1f8;border-radius:6px}
.track span,.track i{position:absolute;background:var(--accent);height:100%;border-radius:6px}
.track i{width:5px;height:18px;top:-4px;background:#ed9220;outline:2px solid white}
.outcomes{padding:22px 16px 6px;font-size:13px;line-height:1.6}
.outcomes p{margin:10px 0 0}.fork .trace-column h3{overflow-wrap:anywhere}.fork .trace-column .message{min-height:39px}
.fork .trace-column .timeline{padding-bottom:14px}

.trace-comparison .progress{color:#4148ad;background:#edeeff;border-radius:8px;padding:7px 11px;font-size:13px}
.trace-comparison .failed{color:#a02b43;background:#ffe8ed;border-radius:8px;padding:7px 11px;font-size:13px}
.track .running{background:repeating-linear-gradient(120deg,#6355cc 0 7px,#857ade 7px 13px)}
.track .stopped{background:#8995aa}
.track .trace-failed{background:#cc425e}
.fork .track{grid-template-columns:minmax(82px,22%) 1fr minmax(76px,18%);font-size:12px}
.track small{font-size:11px;display:block;color:var(--dim)}
.track.nested b{padding-left:12px;border-left:2px solid #dbd6fa;color:#6657b5}
.fork .outcomes{padding:16px}

@container(min-width:671px){
.mixed>.trace-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));row-gap:0}
.mixed>.trace-pair>.trace-column{display:grid;grid-template-rows:subgrid;grid-row:span var(--rows);row-gap:0}
.mixed>.trace-pair>.trace-column>.ordered-flow{grid-row:span var(--steps);grid-template-rows:subgrid}
}
.attempt-log,.retry-policy{display:grid;gap:4px;font-size:12px;line-height:1.45;overflow-wrap:anywhere;color:var(--dim);margin:7px 0}
.attempt-log{padding:6px;border-left:2px solid #cc9032;background:#fffbf1;text-align:left}
.nested-results:has(.ordered-flow){grid-template-columns:1fr}
.nested-results>.has-steps{display:block;text-align:center}
.has-steps>b{display:block;margin:4px 0 14px}
.has-steps>small{display:block;margin:12px 0 0}

.path-cases,.iteration-list{display:grid;gap:10px;margin-top:12px}
.path-cases>section,.iteration-list details{border:1px solid var(--line);padding:11px;border-radius:8px;background:#f8f9fc;color:var(--dim)}
.path-cases>section.taken{border-color:#99d7cc;background:#effbf8;color:#155f56}
.path-cases small{display:block;color:inherit;margin:4px 0}
.iteration-list summary{cursor:pointer;line-height:1.7;font-size:12px}
.iteration-list summary b{display:inline-block;border-radius:50%;background:#e4e7fd;color:#48409b;text-align:center;min-width:22px;margin-right:8px}
.iteration-list>details[open]{background:white}
.iteration-list summary strong{color:#30425c}
.iteration-outcomes:not(:empty){display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 0 15px}
.iteration-outcomes>span:is(.matched,.failed,.review,.progress){font-size:11px;padding:3px 7px}
.nested-results .child-history{font-size:12px;color:var(--accent);padding:4px 8px;border-radius:6px;background:#eeebff}
.nested-results .child-history:hover{background:#dfd8ff}
@container(max-width:670px){
.mixed .ordered-flow{padding:6px}
.mixed .ordered-flow>li,.mixed .path-cases>section,.mixed .iteration-list details,.mixed .auth-control>section{padding:6px}
.mixed .nested-results{grid-template-columns:repeat(auto-fit,minmax(min(105px,100%),1fr))}
}
.observed-flow .step-status{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
.observed-flow .nested-results{margin-top:10px}
.observed-flow .step-evidence{display:block;margin-top:10px;color:var(--dim);font-size:12px}
.observed-flow .deferred{color:var(--dim);font-weight:normal}
.nested-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(125px,100%),1fr));gap:8px;margin-top:12px}
.nested-results section{display:grid;justify-items:center;align-content:start;background:#f7fafb;gap:8px;padding:10px 4px;border-radius:9px;border:1px solid var(--line);min-width:0;overflow-wrap:anywhere}
.nested-results small{font-size:11px;color:var(--dim)}
@container(max-width:670px){.trace-pair{flex-direction:column}.trace-column{flex:auto}}
`;
export function evidence(run) {
  return `<details class="trace-events" data-run="${esc(run.id)}"><summary>${esc(run.item ? run.group + " / " + run.item : "Parent")} · ${esc(run.status.replaceAll("_", " "))} · ${run.events.length} events</summary><p>Run <code>${esc(run.id)}</code></p>
 <table><thead><tr><th>Event</th><th>Type</th><th>Command</th><th>At</th><th>Attempt ID</th><th>Retry target</th></tr></thead>
 <tbody>${run.events.map((e) => `<tr><td>#${e.seq}</td><td>${esc(e.type)}</td><td>${esc(e.key ?? "—")}</td><td>${esc(e.at)}</td><td>${esc(e.attempt ?? "—")}</td><td>${esc(e.retryAt ?? "—")}</td></tr>`).join("")}</tbody></table></details>`;
}
function statusOf(child, ok) {
  if (!child) return "Not observed";
  if (active(child)) return child.status.replaceAll("_", " ");
  if (child.status === "completed") return ok ? "Matched" : "Review";
  return child.status;
}
function tone(child, ok) {
  return ok
    ? "matched"
    : child && active(child)
      ? "progress"
      : child?.status === "failed"
        ? "failed"
        : "review";
}
export function branchStatus(b) {
  const policy = b.policies?.[0];
  return policy?.status && (!policy.reply || b.ok)
    ? policy.status
    : statusOf(b.child, b.ok);
}
export function attemptEvidence(p) {
  if (!p?.status) return "";
  const rows = p.primary.map((e, i) => {
    const delay = Date.parse(e.retryAt) - Date.parse(e.at);
    const detail =
      e.type === "activity.retry_scheduled"
        ? "retry scheduled" +
          (Number.isFinite(delay) ? " (+" + delay + " ms)" : "")
        : e.type.slice(9);
    return `<span>#${e.seq} · Attempt ${i + 1} · ${esc(detail)}</span>`;
  });
  if (p.fallback)
    rows.push(
      `<span>#${p.fallback.seq} · ${esc(p.recovery)} → ${p.backup.length ? "#" + p.backup[0].seq + " " + esc(p.backup[0].type.slice(9)) : "scheduled"}</span>`,
    );
  return rows.length ? `<div class="attempt-log">${rows.join("")}</div>` : "";
}
function nestedList(group) {
  if (!group) return "";
  return `<div class="nested-results">${group.branches
    .map((b) => {
      const id = b.messages[0].id;
      const name = id === b.rule.item ? id : id + " → " + b.rule.item;
      const elapsed = b.observed[1]?.elapsed;
      return `<section class="${b.ordered ? "has-steps" : ""}"><b>${esc(name)}</b><span class="${tone(b.child, b.ok)}">${esc(branchStatus(b))}</span><small>${esc(b.rule.key ?? "Sequence")}${Number.isFinite(elapsed) ? " · " + seconds(elapsed) : ""}</small>${attemptEvidence(b.policies?.[0])}${b.child ? `<button class="child-history" data-act="child-history" data-child="${esc(b.child.id)}" aria-label="View history for ${esc(b.child.group)} / ${esc(b.child.item)}">View history</button>` : ""}${b.ordered ? observedSteps(b.ordered) : nestedList(b.nested)}</section>`;
    })
    .join("")}</div>`;
}
function fork(
  g,
  sheet,
  { run, events, children = [], asOf },
  { branches, matched, joined, ok, rollback },
) {
  const origin = Date.parse(events[0].at);
  const running = active(run);
  const until =
    running && Number.isFinite(Date.parse(asOf))
      ? Date.parse(asOf)
      : children.reduce(
          (end, c) => Math.max(end, Date.parse(c.events.at(-1).at)),
          Date.parse(events.at(-1).at),
        );
  const duration = until - origin;
  const percent = (ms) =>
    Math.max(0, Math.min(100, (100 * (ms - origin)) / Math.max(1, duration)));
  const flat = [];
  function visit(list, depth = 0) {
    for (const b of list) {
      flat.push({ ...b, depth });
      if (b.nested) visit(b.nested.branches, depth + 1);
      for (const step of b.ordered?.steps ?? [])
        if (step.nested) visit(step.nested.branches, depth + 1);
    }
  }
  visit(branches);
  const tracks = flat
    .map(({ rule, child, observed, retries, ok, depth }) => {
      const start = observed[0]?.event ?? child?.events[0];
      const end = observed[1]?.event ?? child?.events.at(-1);
      const finish = child && active(child) ? until : Date.parse(end?.at);
      const begin = Date.parse(start?.at);
      const color = !child
        ? ""
        : active(child)
          ? "running"
          : child.status === "failed"
            ? "trace-failed"
            : child.status === "cancelled"
              ? "stopped"
              : "";
      const bar = start
        ? `<span class="${color}" style="left:${percent(begin)}%;width:${Math.max(0, percent(finish) - percent(begin))}%"></span>`
        : "";
      return `<div class="track ${depth ? "nested" : ""}"><b style="padding-left:${Math.min(depth, 3) * 10}px">${depth ? "↳ " : ""}${esc(rule.item)}</b><div>${bar}${retries.map((e) => `<i style="left:${percent(Date.parse(e.at))}%" title="Retry scheduled"></i>`).join("")}</div><div class="runtime">${esc(statusOf(child, ok))}<small>${start ? seconds(finish - begin) : "—"}</small></div></div>`;
    })
    .join("");
  const rows = branches
    .map((branch) => {
      const { messages, rule, child, ok, other, observed, nested, ordered } =
        branch;
      const outcomes =
        child?.events.filter(
          (e) =>
            e.activity &&
            e.activity === observed[0]?.event.activity &&
            [
              "activity.retry_scheduled",
              "activity.completed",
              "activity.failed",
              "activity.cancelled",
            ].includes(e.type),
        ) ?? [];
      return `<div class="trace-pair"><section class="trace-column"><h3>Authored · ${esc(rule.call)}</h3>${sequence(g, { messages })}</section>
 <section class="trace-column"><h3>Observed · ${esc(observed[0]?.event.key ?? child?.item ?? "No child run")}</h3><div class="outcomes">
 <strong class="${tone(child, ok)}">${esc(branchStatus(branch))}</strong>
 ${ordered ? observedSteps(ordered) : ""}
 ${nested ? `<p>Group · ${esc(rule.key)} · ${nested.matched} / ${nested.branches.length} matched</p>${nestedList(nested)}` : ""}
 ${rule.type === "timer" ? observed.map((o) => `<p>#${o.event.seq} · ${esc(o.event.type)}${o.wrongDuration ? " · Duration differs" : ""}</p>`).join("") : ""}
 ${branch.policies?.length ? attemptEvidence(branch.policies[0]) : outcomes.map((e, i) => `<p><b>${e.attempt ? "Attempt " + (i + 1) : "Outcome"}</b> · ${e.type === "activity.retry_scheduled" ? "Retry scheduled" + (e.retryAt ? " (+" + (Date.parse(e.retryAt) - Date.parse(e.at)) + " ms)" : "") : esc(e.type.slice(9))} · #${e.seq}</p>`).join("")}
 ${other.length ? "<p>Additional events · " + other.map((e) => "#" + e.seq).join(", ") + "</p>" : ""}
 </div></section></div>`;
    })
    .join("");
  const count = flat.reduce((n, b) => n + b.retries.length, 0);
  const state = running
    ? "In progress"
    : run.status !== "completed"
      ? run.status
      : joined
        ? "Joined"
        : "Review fork and join";
  return `<div class="trace-comparison fork" data-status="${esc(run.status)}"><div class="trace-summary"><div><h2>${esc(sheet.value.title)}</h2>${esc(run.workflow.name)} · v${run.workflow.version} · ${esc(run.status.replaceAll("_", " "))} · ${seconds(duration)}${running && asOf ? " · As of " + esc(new Date(asOf).toLocaleTimeString()) : ""}</div><strong class="${tone(run, ok)}">${matched} / ${branches.length} branches matched</strong></div>${rollbackView(rollback)}
 <div class="tracks"><strong>Parallel branches · ${esc(state)} · ${count} ${count === 1 ? "retry" : "retries"}</strong>${tracks}
 <div class="trace-note">Shared time scale · Groups span child runs. Commands start at scheduling.${running ? " Stripes indicate outstanding work." : ""}${count ? " Amber marks a scheduled retry." : ""}</div></div>
 ${rows}<p class="trace-note">Event numbers are local to each run. Attempt start times are unavailable.</p>
 ${[{ ...run, events }, ...children].map(evidence).join("")}</div>`;
}

// Keep the chosen route and its individual child outcomes visible even
// when a long sequence has every iteration collapsed.
export function iterationOverview(iteration) {
  const selected = iteration.steps.flatMap(
    (s) => s.path?.paths?.filter((c) => c.taken) ?? [],
  );
  const branches = [
    ...iteration.steps,
    ...selected.flatMap((c) => c.result.steps),
  ].flatMap((s) => s.nested?.branches ?? []);
  if (!selected.length && !branches.length)
    return iteration.steps
      .map((s) => esc(s.rule.key) + " · " + esc(s.status))
      .join(" &nbsp;→&nbsp; ");
  const route = selected.map((c) => esc(c.id)).join(" / ") || "Parallel";
  const direct = selected
    .flatMap((c) => c.result.steps)
    .find((s) => s.policy?.status && s.status !== "Matched");
  const status =
    direct && (iteration.ok || !direct.ok)
      ? direct.status
      : iteration.ok
        ? "Matched"
        : (iteration.steps.find((s) => !s.ok)?.status ?? "Review");
  return `<strong>${route}</strong> · ${esc(status)}<span class="iteration-outcomes">${branches.map((b) => `<span class="${tone(b.child, b.ok)}">${esc(b.rule.item)} · ${esc(branchStatus(b))}</span>`).join("")}</span>`;
}
function pathEvidence(step) {
  const { path, local, status } = step;
  if (!path) return "";
  if (path.paths)
    return `<div class="path-cases">${path.paths.map((c) => `<section class="${c.taken ? "taken" : ""}"><b>${esc(c.id)}</b> · ${esc(c.guard)}<small>${c.taken ? "Selected" : local.length ? "Not selected" : "No evidence"}</small>${c.taken ? observedSteps(c.result) : ""}</section>`).join("")}</div>`;
  const n = path.iterations.length;
  const count = path.iterations.filter((r) => r.ok).length;
  const summary = n
    ? `${count} of ${n} iterations complete`
    : status === "Matched"
      ? "0 iterations · Skipped"
      : "No iterations observed";
  return `<div class="iteration-list"><b>${summary}</b>${path.iterations
    .map((iteration, i) => {
      const events = iteration.steps.flatMap((s) => s.local);
      const summary = iterationOverview(iteration);
      return `<details data-run="iteration-${esc(events[0]?.id ?? String(i))}"><summary><b>${i + 1}</b><span>${summary}</span></summary>${observedSteps(iteration)}</details>`;
    })
    .join("")}</div>`;
}
function observedSteps(result) {
  const rows = result.steps
    .map((step, i) => {
      const { local, rule, status, ok, nested, retries } = step;
      const style = ok
        ? "matched"
        : status === "In progress"
          ? "progress"
          : status === "Failed" || status === "Order differs"
            ? "failed"
            : !local.length
              ? "deferred"
              : "review";
      const interval =
        local.length > 1
          ? seconds(Date.parse(local.at(-1).at) - Date.parse(local[0].at))
          : "";
      const facts = [
        rule.type === "group" ? "Fork and join" : rule.type,
        local.length > 3
          ? "#" + local[0].seq + " – #" + local.at(-1).seq
          : local.map((e) => "#" + e.seq).join(" → "),
        interval,
        retries.length
          ? retries.length + (retries.length === 1 ? " retry" : " retries")
          : "",
      ].filter(Boolean);
      return `<li><div class="step-status"><strong>${i + 1} · ${esc(rule.key)}</strong><b class="${style}">${esc(status)}</b></div><small class="step-evidence">${esc(facts.join(" · "))}</small>${attemptEvidence(step.policy)}${pathEvidence(step)}${nestedList(nested)}</li>`;
    })
    .join("");
  return (
    (result.extra
      ? '<p class="review">Unmapped commands or children</p>'
      : "") + `<ol class="ordered-flow observed-flow">${rows}</ol>`
  );
}
function mixed(g, sheet, { run, events, children = [], asOf }, result) {
  const state = active(run) ? "In progress" : run.status;
  const elapsed =
    Date.parse(asOf ?? events.at(-1).at) - Date.parse(events[0].at);
  return `<div class="trace-comparison fork mixed" data-status="${esc(run.status)}">
 <div class="trace-summary"><div><h2>${esc(sheet.value.title)}</h2>${esc(run.workflow.name)} · ${esc(state)} · ${seconds(elapsed)}${asOf ? " · As of " + esc(new Date(asOf).toLocaleTimeString()) : ""}</div>
 <strong class="${tone(run, result.ok)}">${result.matched} / ${result.steps.length} steps matched</strong></div>${rollbackView(result.rollback)}
 ${result.extra ? '<p class="review">Unmapped commands or children</p>' : ""}<div class="trace-pair" style="--steps:${result.steps.length};--rows:${result.steps.length + 1}"><section class="trace-column"><h3>Authored · Forma</h3>${orderedView(g, sheet.value.messages)}</section>
 <section class="trace-column"><h3>Observed · Centurion</h3>${observedSteps({ ...result, extra: false })}</section></div>
 <p class="trace-note">Steps run in order. Event numbers belong to the enclosing run. Branches and iterations are identified by command keys.</p>
 ${[{ ...run, events }, ...children].map(evidence).join("")}</div>`;
}
