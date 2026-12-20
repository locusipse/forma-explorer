import { esc } from "@locusipse/ui-framework";
import { sequence } from "./authored.js";
import { compare } from "./observation.js";

const seconds = (ms) =>
  Number.isFinite(ms)
    ? (ms / 1000).toFixed(3).replace(/\.000$/, "") + " s"
    : "unknown duration";
export function comparison(g, sheet, data) {
  const { messages, observed, other, matched, ok } = compare(g, sheet, data);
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
@container(max-width:670px){.trace-pair{flex-direction:column}.trace-column{flex:auto}}
`;
