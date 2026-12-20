import { baselineCoverage, compareEdges } from "./model-baseline.js";
import { esc } from "@locusipse/ui-framework";
import {
  analyzeMachine,
  transitionCoverage,
  coverageDelta,
} from "./conformance.js";
import { behavior } from "./authored.js";
import { drawBehavior } from "./behavior.js";
import { compare } from "./observation.js";
import { evidence } from "./compare.js";
import { viewport } from "./execution.js";

function entry({ from, to, event, rule, issue }) {
  const label = rule
    ? rule.event + (rule.guard ? " [" + rule.guard + "]" : "")
    : event.type;
  const targets = to ? " → " + esc(to.title) : "";
  return `<button class="audit-event ${issue ? "audit-error" : ""}" data-act="transition:${from.index}"><b>#${event.seq} · ${esc(issue ?? label)}</b>
 <span>${esc(from.title)}${targets}</span>
 <small>${issue ? esc(label) + " · " : ""}${esc(event.type)}${event.key ? " · " + esc(event.key) : ""}</small>
 ${
   issue
     ? `<small>Expected · ${
         from.next
           .filter((t) => !t.deviation)
           .map((t) => esc(t.event + (t.guard ? " [" + t.guard + "]" : "")))
           .join(", ") || "No outgoing transition"
       }</small>`
     : ""
 }</button>`;
}
function stateLinks(states, category) {
  return states
    .map(
      (s) =>
        `<button class="audit-link ${category}" data-act="transition:${s.index}">${esc(s.title)}</button>`,
    )
    .join("");
}
function coveragePanel({ runs, edges, covered }) {
  const rows = [...edges]
    .sort((a, b) => a.runs - b.runs)
    .map(
      ({ from, target, edge, hits, runs }) =>
        `<button class="audit-event ${runs ? "" : "audit-warning"}" data-act="transition:${from.index}">
   <b>${esc(edge.event)}${edge.guard ? " [" + esc(edge.guard) + "]" : ""}</b>
   <span>${esc(from.title)} → ${esc(target)}</span><small>${runs} run${runs === 1 ? "" : "s"} · ${hits} traversal${hits === 1 ? "" : "s"}</small></button>`,
    )
    .join("");
  return `<details data-run="coverage"><summary>Transition coverage · ${covered}/${edges.length} reachable · ${runs} run${runs === 1 ? "" : "s"}</summary>
 <p>Finished runs with the same workflow, mapping and path. Inconsistent child evidence is excluded. Gaps appear first.</p>${rows}</details>`;
}
function modelComparison(archive, data, branch, current) {
  try {
    const { revision, version, stats } = baselineCoverage(
      archive,
      data,
      branch,
    );
    const changes = compareEdges(stats, current);
    const summary = ({ runs, covered, edges }) =>
      runs
        ? covered + "/" + edges.length + " · " + runs + " runs"
        : "No finished runs";
    return `<details class="revision-panel" data-run="model" open><summary>Authored model comparison</summary>
 <div>v${version} · ${esc(revision.slice(0, 8))} <b>${summary(stats)}</b></div>
 <div>v${data.run.workflow.version} · ${esc(data.mapping.graph.slice(0, 8))} <b>${summary(current)}</b></div>
 ${
   changes
     .map(({ item: { from, target, edge }, change }) => {
       const text = `<b>${change} · ${esc(edge.event)}${edge.guard ? " [" + esc(edge.guard) + "]" : ""}</b><span>${esc(from.title)} → ${esc(target)}</span>`;
       return change === "Removed"
         ? `<p class="audit-event">${text}</p>`
         : `<button class="audit-event ${change === "Lost" ? "audit-error" : "gain"}" data-act="transition:${from.index}">${text}</button>`;
     })
     .join("") ||
   (stats.runs && current.runs
     ? "Same reachable transitions and coverage."
     : "Coverage comparison unavailable.")
 }</details>`;
  } catch {
    return "<p>Model baseline unavailable for this path.</p>";
  }
}
function revisionPanel(current, others, baseline) {
  const changes = coverageDelta(baseline.stats, current.stats);
  const label = ({ stats }) =>
    stats.covered +
    "/" +
    stats.edges.length +
    " · " +
    stats.runs +
    " run" +
    (stats.runs === 1 ? "" : "s");
  return `<section class="revision-panel"><b>Coverage by revision</b>
 <label>Baseline <select data-baseline>${others.map((o) => `<option value="${esc(o.id)}" ${o === baseline ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>
 <div>v${baseline.version} <b>${label(baseline)}</b></div>
 <div>${esc(current.label)} <b>${label(current)}</b></div>
 ${
   changes === null
     ? "No finished runs on this path for one or both revisions."
     : changes.length
       ? changes
           .map(
             ({ from, target, edge, change, previous, runs }) =>
               `<button data-act="transition:${from.index}" class="audit-event ${change === "Lost" ? "audit-error" : "gain"}"><b>${change} · ${esc(edge.event)}${edge.guard ? " [" + esc(edge.guard) + "]" : ""}</b><span>${esc(from.title)} → ${esc(target)}</span><small>Runs hitting this edge · ${previous} → ${runs}</small></button>`,
           )
           .join("")
       : "Same transitions covered."
 }</section>`;
}
function signature({ mapping: m }) {
  return JSON.stringify(
    [m.product, m.graph, m.workflow.name, m.stateMachine],
    (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([a], [b]) =>
              a < b ? -1 : a > b ? 1 : 0,
            ),
          )
        : value,
  );
}
export function drawMachine(slot, g, sheet, data, pool = new Map(), selection) {
  const family = data ? compare(g, sheet, data) : analyzeMachine(sheet.value);
  const oldAudit = slot.querySelector(".audit");
  const selected =
    selection ??
    (oldAudit?.dataset.run === data?.run.id ? oldAudit?.dataset.child : null);
  const branch = family.branches?.find((b) => b.child.id === selected);
  const model = branch?.model ?? family;
  const stream = branch?.child ?? data?.run;
  let controls = "",
    coverage = "";
  if (data) {
    const groups = new Map();
    function add({ run }, result) {
      const { version, source_sha256: hash } = run.workflow;
      const id = version + "-" + hash;
      if (!groups.has(id))
        groups.set(id, {
          id,
          version,
          label: "v" + version + " · " + hash.slice(0, 8),
          families: new Map(),
        });
      groups.get(id).families.set(run.id, result);
    }
    add(data, family);
    const key = signature(data);
    for (const [id, other] of pool) {
      if (id === data.run.id || signature(other) !== key) continue;
      try {
        add(other, compare(g, sheet, other));
      } catch {
        continue;
      }
    }
    const [current, ...others] = [...groups.values()].map((group) => ({
      ...group,
      stats: transitionCoverage(model, branch?.path, group.families),
    }));
    coverage = coveragePanel(current.stats);
    if (others.length) {
      others.sort((a, b) => b.version - a.version);
      const baseline =
        others.find(
          (o) => o.id === oldAudit?.querySelector("[data-baseline]")?.value,
        ) ??
        others.find((o) => o.version < current.version) ??
        others[0];
      coverage = revisionPanel(current, others, baseline) + coverage;
    }
    if (g.baseline)
      coverage =
        modelComparison(g.baseline, data, branch, current.stats) + coverage;
    if (family.branches.length || family.problems.length) {
      const options = [
        { model: family, path: ["Parent"], child: data.run },
        ...family.branches,
      ];
      controls = `<nav class="audit-branches" aria-label="Workflow paths">${options
        .map(
          ({ model, path, child, reason }, i) =>
            `<button data-stream="${i}" aria-pressed="${stream === child}">${esc(path.join(" / "))} · ${esc(reason ?? child.status.replaceAll("_", " "))} · ${model.issues.length ? `<strong>${model.issues.length} deviation${model.issues.length === 1 ? "" : "s"}</strong>` : model.live ? "Live" : "Matched"}</button>`,
        )
        .join("")}</nav>
       ${family.problems.map((p) => `<div class="audit-problem">${esc(p.path.join(" / "))} · ${esc(p.issue)}</div>`).join("")}`;
    }
  }
  const issues = model.issues ?? [];
  const findings = family.findings ?? [];
  const outcome = !data
    ? "Authored machine"
    : findings.length
      ? findings.length +
        " run " +
        (findings.length === 1 ? "deviation" : "deviations")
      : family.live
        ? "Matches so far"
        : "Run matches";
  const failures = issues.filter((v) => v.issue === "Unhandled failure").length;
  const unexpected = issues.filter(
    (v) => v.issue === "Unexpected transition",
  ).length;
  const summary = data
    ? `<div class="audit-totals"><span>${model.steps.filter((s) => s.visits).length} / ${model.steps.length} states visited</span><span>${unexpected} unexpected transition${unexpected === 1 ? "" : "s"}</span><span>${failures} unhandled failure${failures === 1 ? "" : "s"}</span><span>${model.unreachable.length} unreachable</span></div>`
    : "";
  const report = `${coverage}${issues.length ? "<b>Run deviations</b>" + issues.map(entry).join("") : ""}
 ${model.unreachable.length ? "<b>Unreachable from start</b>" + stateLinks(model.unreachable, "audit-warning") : ""}
 ${model.unvisited?.length ? `<details data-run="unvisited"><summary>Reachable but unvisited · ${model.unvisited.length}</summary>${stateLinks(model.unvisited, "")}</details>` : ""}
 ${data ? "<b>Recorded path</b>" + model.trail.map(entry).join("") : "<b>Authored states</b>" + stateLinks(model.steps, "")}`;
  const old = slot.querySelector(".state-board");
  const restore =
    old &&
    oldAudit.dataset.run === data?.run.id &&
    oldAudit.dataset.child === (branch?.child.id ?? "")
      ? {
          scale: old.dataset.scale,
          x: old.scrollLeft,
          y: old.scrollTop,
          trail: slot.querySelector("aside").scrollTop,
        }
      : null;
  slot.innerHTML = `<div class="sheet execution trace-comparison audit" data-child="${esc(branch?.child.id ?? "")}" data-run="${esc(data?.run.id ?? "")}">
 <div class="trace-summary"><div><h2>${esc(branch ? g.byId.get(branch.owner).name : sheet.node.label || sheet.node.name)}</h2>${data ? esc(branch ? branch.path.join(" / ") : data.run.workflow.name + " · Parent workflow") + " · " + esc(stream.status.replaceAll("_", " ")) : "Select a mapped Centurion run to compare transitions."}</div><strong class="${findings.length ? "failed" : data ? "matched" : ""}">${outcome}</strong></div>
 ${controls}${summary}
 <div class="state-stage"><div class="state-pane"><div class="state-tools"><button data-zoom="fit">Fit width</button><button data-zoom="out" aria-label="Zoom out">−</button><output></output><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="current">${data ? "Current state" : "Start"}</button></div>
 <div class="state-board">${behavior(model)}</div><p class="trace-note">${data ? "Green marks observed transitions. Dashed red paths are absent from the model. " : ""}Amber marks states with no path from the initial state.</p></div>
 <aside>${report}</aside></div>
 ${data ? evidence(branch?.child ?? { ...data.run, events: data.events }) : ""}</div>`;
  const baseline = slot.querySelector("[data-baseline]");
  if (baseline)
    baseline.onchange = () => {
      const opened = slot.querySelector('[data-run="coverage"]').open;
      drawMachine(slot, g, sheet, data, pool);
      slot.querySelector('[data-run="coverage"]').open = opened;
      slot.querySelector("[data-baseline]").focus({ preventScroll: true });
    };
  for (const button of slot.querySelectorAll("[data-stream]"))
    button.onclick = () => {
      const child = family.branches[Number(button.dataset.stream) - 1]?.child;
      drawMachine(slot, g, sheet, data, pool, child?.id ?? "");
      slot
        .querySelector('[aria-pressed="true"]')
        .focus({ preventScroll: true });
    };
  const stage = slot.querySelector(".state-stage"),
    list = stage.querySelector(".steps");
  drawBehavior(list, model, "states")
    .then(() => {
      if (!list.isConnected) return;
      viewport(stage, list, restore);
      if (!restore && issues.length) {
        const problem = list.querySelector(".problem");
        const board = stage.querySelector(".state-board");
        if (problem) {
          const box = board.getBoundingClientRect(),
            target = problem.getBoundingClientRect();
          board.scrollBy?.(
            target.x - box.x + (target.width - box.width) / 2,
            target.y - box.y + (target.height - box.height) / 2,
          );
        }
      }
    })
    .catch(() => list.setAttribute("aria-label", "Transitions"));
}
export const machineStyles = `
.revision-panel{display:grid;gap:8px;font-size:13px;padding:12px;background:#f3f6fc;border-radius:10px;color:#354768}
.revision-panel div,.revision-panel label{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px}
.revision-panel select{font:inherit;max-width:100%;border:1px solid #bccae1;padding:4px;border-radius:6px;background:white}
.audit .state-stage aside .gain{color:#116048;background:#def6ea;border-radius:8px}
.audit-branches{display:flex;flex-wrap:wrap;gap:6px}
.audit .audit-branches button{white-space:normal;max-width:100%;height:auto;display:block;line-height:1.4;border:1px solid #d2ddeb;border-radius:8px;padding:9px 12px;background:white;color:#38496a;cursor:pointer;overflow-wrap:anywhere}
.audit .audit-branches button[aria-pressed=true]{background:#e5edff;border-color:var(--accent);color:var(--accent)}
.audit-branches strong,.audit-problem{color:#af2542}
.audit aside details p{font-size:12px;color:#536484}
.audit-totals{display:flex;flex-wrap:wrap;gap:8px 20px;color:#405272;padding:12px 14px;border:1px solid #e1e6f0;border-radius:10px;background:white;font-size:13px}
.audit aside>b,.audit aside summary{display:block;margin:9px 0 6px;font-size:13px;color:#394967}
.audit aside summary{cursor:pointer;color:var(--accent);display:list-item}
.audit-event span{display:block;margin-top:4px}
.audit .state-stage aside .audit-error,.audit .routed .deviation{background:#ffecef;color:#a92c42;border-radius:8px}
.audit .state-stage aside .audit-warning,.audit .steps .unreachable{border:1px dashed #c59130;background:#fff5da;color:#795415;border-radius:10px}
.audit .steps .visited:not(.unreachable){border-color:#51a995;background:#e6f7f1}
.audit .steps .problem{box-shadow:0 0 0 3px #d35569}
.audit .routed .traversed{color:#086b57;background:#e5f6f0}
.audit .state-stage aside button:hover{box-shadow:inset 0 0 0 2px var(--accent)}
.audit .state-stage aside{max-height:76vh}
.audit .uml-step:focus{outline:3px solid var(--accent);outline-offset:4px}
@container(max-width:700px){.audit .state-stage aside{grid-row:1;max-height:220px}.audit-totals{display:grid;grid-template-columns:1fr 1fr}}`;
