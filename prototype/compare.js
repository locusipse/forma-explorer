import { esc } from "@locusipse/ui-framework";
import { sequence } from "./authored.js";
import { compare } from "./observation.js";

const seconds = (ms) =>
  Number.isFinite(ms)
    ? (ms / 1000).toFixed(3).replace(/\.000$/, "") + " s"
    : "unknown duration";
export function comparison(g, sheet, data) {
  const result = compare(g, sheet, data);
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
    missing.length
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
    (notes.length
      ? '<p class="review">' + esc(notes.join(" · ")) + "</p>"
      : "") +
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
    '<details class="trace-events"><summary>Run history · ' +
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
.track div{position:relative;height:10px;background:#f0f1f8;border-radius:6px}
.track span,.track i{position:absolute;background:var(--accent);height:100%;border-radius:6px}
.track i{width:5px;height:18px;top:-4px;background:#ed9220;outline:2px solid white}
.outcomes{padding:22px 16px 6px;font-size:13px;line-height:1.6}
.outcomes p{margin:10px 0 0}.fork .trace-column h3{overflow-wrap:anywhere}.fork .trace-column .message{min-height:39px}
.fork .trace-column .timeline{padding-bottom:14px}
@container(max-width:670px){.trace-pair{flex-direction:column}.trace-column{flex:auto}}
`;
function evidence(run) {
  return `<details class="trace-events"><summary>${esc(run.item ?? "Parent")} · ${esc(run.status)} · ${run.events.length} events</summary><p>Run <code>${esc(run.id)}</code></p>
 <table><thead><tr><th>Event</th><th>Type</th><th>Command</th><th>At</th><th>Attempt ID</th><th>Retry target</th></tr></thead>
 <tbody>${run.events.map((e) => `<tr><td>#${e.seq}</td><td>${esc(e.type)}</td><td>${esc(e.key ?? "—")}</td><td>${esc(e.at)}</td><td>${esc(e.attempt ?? "—")}</td><td>${esc(e.retryAt ?? "—")}</td></tr>`).join("")}</tbody></table></details>`;
}
function fork(
  g,
  sheet,
  { run, events, children = [] },
  { branches, matched, joined, ok },
) {
  const origin = Date.parse(events[0].at);
  const duration = Date.parse(events.at(-1).at) - origin;
  const percent = (e) =>
    Math.max(
      0,
      Math.min(
        100,
        (100 * (Date.parse(e.at) - origin)) / Math.max(1, duration),
      ),
    );
  const tracks = branches
    .map(({ rule, observed, retries }) => {
      const [start, end] = observed;
      const bar =
        start && end
          ? `<span style="left:${percent(start.event)}%;width:${Math.max(0, percent(end.event) - percent(start.event))}%"></span>`
          : "";
      return `<div class="track"><b>${esc(rule.item)}</b><div>${bar}${retries.map((e) => `<i style="left:${percent(e)}%" title="Retry scheduled"></i>`).join("")}</div>${seconds(end?.elapsed)}</div>`;
    })
    .join("");
  const rows = branches
    .map(({ messages, rule, child, ok, other, observed }) => {
      const outcomes =
        child?.events.filter(
          (e) =>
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
 <strong class="${ok ? "matched" : "review"}">${ok ? "Matched" : child ? "Review · " + esc(child.status) : "Child missing"}</strong>
 ${outcomes.map((e, i) => `<p><b>${e.attempt ? "Attempt " + (i + 1) : "Outcome"}</b> · ${e.type === "activity.retry_scheduled" ? "Retry scheduled" + (e.retryAt ? " (+" + (Date.parse(e.retryAt) - Date.parse(e.at)) + " ms)" : "") : esc(e.type.slice(9))} · #${e.seq}</p>`).join("")}
 ${other.length ? "<p>Unmapped events · " + other.map((e) => "#" + e.seq).join(", ") + "</p>" : ""}
 </div></section></div>`;
    })
    .join("");
  const count = branches.reduce((n, b) => n + b.retries.length, 0);
  return `<div class="trace-comparison fork"><div class="trace-summary"><div><h2>${esc(sheet.value.title)}</h2>${esc(run.workflow.name)} · v${run.workflow.version} · ${esc(run.status)} · ${seconds(duration)}</div><strong class="${ok ? "matched" : "review"}">${matched} / ${branches.length} branches matched</strong></div>
 <div class="tracks"><strong>Parallel branches · ${joined ? "Joined" : "Review fork and join"} · ${count} ${count === 1 ? "retry" : "retries"}</strong>${tracks}
 <div class="trace-note">Activity schedule to completion · Shared time scale${count ? " · Amber marks a scheduled retry" : ""}</div></div>
 ${rows}<p class="trace-note">Event numbers are local to each run. Attempt start times are unavailable.</p>
 ${[{ ...run, events }, ...children].map(evidence).join("")}</div>`;
}
