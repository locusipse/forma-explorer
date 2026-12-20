import { esc } from "@locusipse/ui-framework";
import { behavior, callPolicy } from "./authored.js";
import { drawBehavior } from "./behavior.js";
import { compare, active } from "./observation.js";
import {
  branchStatus,
  attemptEvidence,
  rollbackView,
  evidence,
  iterationOverview,
} from "./compare.js";

// One state machine per event stream. A child's event numbers cannot establish
// ordering relative to a sibling or the parent.
// Use the validated mapping to distinguish fallback activity from a normal
// call. Equal local command keys in sibling runs must stay independent.
function fallbackEvents(result, events = new Set()) {
  if (!result) return events;
  for (const policy of result.policies ?? [])
    if (policy.fallback) events.add(policy.fallback);
  for (const step of result.steps ?? []) {
    if (step.policy?.fallback) events.add(step.policy.fallback);
    fallbackEvents(step.nested, events);
    for (const i of step.path?.iterations ?? []) fallbackEvents(i, events);
    for (const c of step.path?.paths ?? [])
      if (c.taken) fallbackEvents(c.result, events);
  }
  for (const branch of result.branches ?? [])
    fallbackEvents(branch.ordered ?? branch.nested ?? branch, events);
  return events;
}
export function lifecycle(run, fallbacks = new Set()) {
  const steps = [],
    byName = new Map(),
    trail = [];
  function state(name) {
    if (!byName.has(name)) {
      const step = {
        id: String(steps.length),
        title: name,
        next: [],
        visits: 0,
      };
      steps.push(step);
      byName.set(name, step);
    }
    return byName.get(name);
  }
  function connect(from, to, event) {
    const prior = from.next.find((t) => t.to === to.id && t.event === event);
    if (prior) prior.count++;
    else from.next.push({ to: to.id, event, count: 1 });
  }
  if (!run) {
    for (const [from, event, to] of [
      ["Ready", "start", "Executing"],
      ["Executing", "success", "Completed"],
      ["Executing", "error", "Failed"],
      ["Executing", "cancel", "Cancelled"],
    ])
      connect(state(from), state(to), event);
  } else {
    let current;
    for (const e of run.events) {
      const undo = e.key?.startsWith("rollback/");
      const phase = {
        "workflow.started": "Executing",
        "children.requested": "Waiting for branches",
        "children.resolved":
          e.succeeded === e.count ? "Executing" : "Branch failure",
        "timer.scheduled": "Waiting for timer",
        "timer.fired": "Executing",
        "activity.scheduled": fallbacks.has(e)
          ? "Running fallback"
          : undo
            ? e.key.endsWith("/resume")
              ? "Resuming cleanup"
              : "Compensating"
            : "Waiting for activity",
        "activity.retry_scheduled": "Retry pending",
        "activity.completed":
          e.passed === false
            ? "Check failed"
            : undo
              ? "Cleanup progressing"
              : "Executing",
        "activity.failed": undo ? "Cleanup failed" : "Activity failed",
        "interaction.requested": "Waiting for operator",
        "interaction.answered":
          e.decision === "approve"
            ? "Retry approved"
            : e.decision === "reject"
              ? "Retry declined"
              : "Decision recorded",
        "workflow.cancel_requested": "Cancelling",
        "workflow.cancelled": "Cancelled",
        "workflow.failed": "Failed",
        "workflow.completed": "Completed",
      }[e.type];
      if (typeof phase !== "string") continue;
      const next = state(phase);
      next.visits++;
      if (current)
        connect(current, next, e.type.split(".").at(-1).replaceAll("_", " "));
      trail.push({ step: next, event: e });
      current = next;
    }
    if (current) {
      current.current = true;
      current.terminal = !active(run);
    }
  }
  return { initial: steps[0].id, steps, trail };
}
export function viewport(stage, list, restore) {
  const board = stage.querySelector(".state-board");
  const controls = stage.querySelector(".state-tools");
  const width = parseFloat(list.style.width);
  function scale(value) {
    const fit = Math.min(1, Math.max(0.05, (board.clientWidth - 28) / width));
    const factor =
      value === "fit" ? fit : Math.min(2, Math.max(fit, Number(value)));
    board.dataset.scale = value;
    list.style.zoom = String(factor);
    controls.querySelector("output").textContent =
      Math.round(factor * 100) + "%";
  }
  function center(item) {
    if (!item) return;
    if (Number(list.style.zoom) < 0.8) scale(1);
    item.focus({ preventScroll: true });
    const frame = board.getBoundingClientRect(),
      target = item.getBoundingClientRect();
    board.scrollBy?.(
      target.x + target.width / 2 - frame.x - frame.width / 2,
      target.y + target.height / 2 - frame.y - frame.height / 2,
    );
    item.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  scale(restore?.scale || "fit");
  if (restore) {
    board.scrollTop = restore.y;
    board.scrollLeft = restore.x;
    stage.querySelector("aside").scrollTop = restore.trail;
  }
  controls.onclick = (e) => {
    const op = e.target.closest("button")?.dataset.zoom;
    if (!op) return;
    if (op === "current")
      return center(
        list.querySelector(".current") ?? list.querySelector(".uml-step"),
      );
    if (op === "fit") {
      scale("fit");
      board.scrollTo?.(0, 0);
      return;
    }
    scale(Number(list.style.zoom) * (op === "in" ? 1.25 : 0.8));
  };
  stage.onclick = (e) => {
    const target = e.target.closest('[data-act^="transition:"]');
    if (!target) return;
    e.stopPropagation();
    center(
      list.querySelectorAll(".uml-step")[
        Number(target.dataset.act.split(":")[1])
      ],
    );
  };
}
function stateView(slot, runs, restore, result) {
  const selected = slot.querySelector("select");
  const stage = slot.querySelector(".state-stage");
  function draw() {
    const run = runs.find((v) => v.id === selected?.value) ?? runs[0];
    const model = lifecycle(run, fallbackEvents(result));
    stage.onclick = null;
    stage.innerHTML = `<div class="state-pane"><div class="state-tools"><button data-zoom="fit">Fit width</button><button data-zoom="out" aria-label="Zoom out">−</button><output></output><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="current">${run ? "Current state" : "Start"}</button></div><div class="state-board">${behavior(model)}</div></div><aside><b>${run ? "Recorded transitions" : "Run lifecycle"}</b>${run ? model.trail.map(({ step, event: e }) => `<button data-act="transition:${step.id}"><b>#${e.seq} · ${esc(step.title)}</b><small>${esc(e.type)}${e.key ? " · " + esc(e.key) : ""}</small></button>`).join("") : "<p>Choose a run to inspect its actual transitions, including retries, waiting and recovery.</p>"}</aside>`;
    const list = stage.querySelector(".steps");
    drawBehavior(list, model, "states")
      .then(() => {
        if (list.isConnected) viewport(stage, list, restore);
        restore = null;
      })
      .catch(() => {
        list.setAttribute("aria-label", "Transitions");
      });
  }
  if (selected)
    selected.onchange = () => {
      restore = null;
      draw();
    };
  draw();
}

function badge(text, ok) {
  if (!text) return "";
  const cls = ok
    ? "good"
    : /fail|cancel|declin|exhaust|differ/i.test(text)
      ? "bad"
      : "idle";
  return `<span class="flow-badge ${cls}">${esc(text)}</span>`;
}
function parallel(g, messages, group) {
  const calls = messages.filter((m) => m.kind === "call");
  const rows = calls
    .map((m, i) => {
      const b = group?.branches[i];
      const sub = m.sequence
        ? flow(g, m.sequence.messages, b?.ordered)
        : m.fanOut
          ? parallel(g, m.fanOut.messages, b?.nested)
          : "";
      return `<div class="flow-lane">${action(g, m, b ? branchStatus(b) : "", b?.ok, b?.policies?.[0])}${sub}${b?.child ? `<button class="flow-link" data-act="child-history" data-child="${esc(b.child.id)}">Child history ↗</button>` : ""}</div>`;
    })
    .join("");
  return `<div class="flow-fork"><b>Fork · ${calls.length} branches</b><div class="flow-lanes">${rows}</div><b>Join${group ? " · " + group.matched + " / " + calls.length + " matched" : ""}</b></div>`;
}
function action(g, m, status, ok, policy) {
  const target = g.byId.get(m.to);
  return `<div class="flow-action"><b>${esc(m.label || m.id)}</b><button class="flow-link" data-act="participant:${target.idx}">${esc(target.name)} · ${esc(m.operation)}</button>${badge(status, ok)}${policy ? attemptEvidence(policy) : callPolicy(m)}</div>`;
}
function flow(g, messages, result) {
  let index = 0;
  const rows = messages
    .filter((m) => m.kind !== "reply")
    .map((m) => {
      const step = result?.steps?.[index++];
      if (m.loop) {
        const iterations = step?.path?.iterations;
        const body = iterations
          ? iterations
              .map(
                (r, i) =>
                  `<details data-run="iteration-${esc(r.steps[0]?.local[0]?.id ?? m.id + i)}" ${i === iterations.length - 1 ? "open" : ""}><summary>Iteration ${i + 1} · ${iterationOverview(r)}</summary>${flow(g, m.loop.messages, r)}</details>`,
              )
              .join("") || "<small>No iterations observed</small>"
          : flow(g, m.loop.messages);
        return `<div class="flow-loop"><b>↻ ${esc(m.loop.guard)} · ${m.loop.min}–${m.loop.max}</b>${step?.path?.issue ? badge(step.path.issue, false) : ""}${body}</div>`;
      }
      if (m.choice)
        return `<div class="flow-choice"><b>◆ ${esc(m.label || m.id)}</b>${step?.path?.issue ? badge(step.path.issue, false) : ""}<div class="flow-options">${m.choice.cases
          .map((c, i) => {
            const path = step?.path?.paths[i];
            return `<div class="${path && !path.taken ? "bypassed" : ""}"><b>[${esc(c.guard)}]</b>${path && !path.taken ? "<small>Not selected</small>" : flow(g, c.messages, path?.result)}</div>`;
          })
          .join("")}</div>◆ Merge</div>`;
      if (m.kind === "parallel")
        return parallel(g, m.fanOut.messages, step?.nested);
      const matched = result?.observed?.find(
        (o) =>
          o.message.replyTo === m.id ||
          (m.kind === "signal" && o.message.id === m.id),
      );
      const policy =
        step?.policy ??
        result?.policies?.find(
          (p) =>
            p.start?.key ===
            result.observed.find((o) => o.message.id === m.id)?.event.key,
        );
      return action(
        g,
        m,
        step?.status ??
          policy?.status ??
          (matched?.match ? "Matched" : result ? "Not matched" : ""),
        step?.ok ?? matched?.match,
        policy,
      );
    });
  return `<div class="flow-stack">${result?.extra ? '<div class="review">Unmapped commands or children</div>' : ""}${rows.join("")}</div>`;
}

export function drawExecution(slot, g, id, sheet, data) {
  const result = data && compare(g, sheet, data);
  const runs = data
    ? [{ ...data.run, events: data.events }, ...(data.children ?? [])]
    : [];
  const prev = slot.querySelector(".state-picker")?.value;
  const board = slot.querySelector(".state-board");
  const restore =
    board && slot.querySelector(".execution")?.dataset.root === data?.run.id
      ? {
          scale: board.dataset.scale,
          x: board.scrollLeft,
          y: board.scrollTop,
          trail: slot.querySelector("aside").scrollTop,
        }
      : null;
  const scenario = sheet.value;
  const states = id === "states";
  const selector =
    runs.length > 1
      ? `<label>Event stream <select class="state-picker">${runs.map((v) => `<option value="${esc(v.id)}" ${v.id === prev ? "selected" : ""}>${esc(v.item ? v.group + " / " + v.item : "Parent workflow")} · ${esc(v.status)}</option>`).join("")}</select></label>`
      : "";
  const body = states
    ? `${selector}<div class="state-stage"></div>`
    : `<div class="activity-path"><span class="flow-start">● Start</span>${scenario.parallel ? parallel(g, scenario.messages, result) : flow(g, scenario.messages, result)}${rollbackView(result?.rollback)}<b>${data && active(data.run) ? "◷" : "◉"} ${data ? esc(data.run.status.replaceAll("_", " ")) : "End"}</b></div>`;
  slot.innerHTML = `<div class="sheet execution trace-comparison" data-root="${esc(data?.run.id ?? "")}"><div class="trace-summary"><div><h2>${esc(scenario.title)}</h2>${states ? (data ? "Observed states · repeated transitions folded" : "Execution lifecycle") : "Activity · derived from the authored sequence"}</div>${data ? `<b>${esc(data.run.workflow.name)} · ${esc(data.run.status.replaceAll("_", " "))}</b>` : ""}</div>${body}${runs.map(evidence).join("")}</div>`;
  if (states) stateView(slot, runs, restore, result);
}
