import { btn, esc } from "@locusipse/ui-framework";

export const authored = [
  {
    id: "sequence",
    title: "UML · Sequence",
    description: "Authored scenario · messages in specification order",
  },
  {
    id: "classes",
    title: "UML · Classes",
    description: "Declared entities, fields and associations",
  },
  {
    id: "states",
    title: "UML · State machine",
    description: "State transitions and observed execution paths",
  },
  {
    id: "activity",
    title: "UML · Activity",
    description: "Decisions, parallel flows and recovery",
  },
  {
    id: "deployment",
    title: "UML · Deployment",
    description: "Declared environments, hosts and artifacts",
  },
];
export function sheets(g, id) {
  if (!authored.some((d) => d.id === id)) return [];
  const list = [];
  for (const node of g.nodes) {
    const d = node.diagrams;
    if (!d) continue;
    if (id === "sequence") {
      for (const value of d.sequences ?? [])
        list.push({
          node,
          value,
          id: node.id + "/" + value.id,
          title: value.title + " · " + node.name,
        });
    } else {
      const value =
        d[
          {
            classes: "entities",
            states: "stateMachine",
            activity: "activity",
            deployment: "deployments",
          }[id]
        ];
      if (value && value.length !== 0)
        list.push({
          node,
          value,
          id: node.id,
          title: node.name,
          machine: id === "states",
        });
    }
  }
  if (["states", "activity"].includes(id)) {
    for (const sheet of sheets(g, "sequence"))
      list.push({
        ...sheet,
        derived: true,
        title: "Scenario · " + sheet.title,
      });
  }
  return list;
}
function participant(node) {
  return (
    '<button class="participant" data-act="participant:' +
    node.idx +
    '">' +
    esc(node.name).replaceAll(".", ".<wbr>") +
    "</button>"
  );
}
export function callPolicy(m) {
  const r = m.retry;
  return (
    (m.compensate
      ? `<small class="undo-policy">On rollback → ${esc(m.compensate)}${m.compensationPolicy ? " · Up to " + esc(String(m.compensationPolicy.maxAttempts)) + " attempts" + (m.compensationPolicy.manualRetry ? " · Ask before one more retry" : "") : ""}</small>`
      : "") +
    (r
      ? `<small class="retry-policy">Up to ${esc(String(r.maxAttempts))} attempts${r.recovery ? " · On exhaustion → " + esc(r.recovery) : ""}</small>`
      : "")
  );
}
export function orderedView(g, messages) {
  let step = 0;
  const rows = messages
    .map((m, i) => {
      if (m.kind === "reply") return "";
      step++;
      if (m.choice || m.loop) {
        const body = m.choice
          ? m.choice.cases
              .map(
                (c) =>
                  `<section><strong>${esc(c.id)}</strong> · ${esc(c.guard)}${orderedView(g, c.messages)}</section>`,
              )
              .join("")
          : `<section><strong>${m.loop.min}–${m.loop.max} iterations</strong> · ${esc(m.loop.guard)}${orderedView(g, m.loop.messages)}</section>`;
        return `<li><strong>${step} · ${esc(m.label || m.id)}</strong><span class="control-kind">${m.choice ? "ALT · Choose one" : "LOOP"}</span><div class="auth-control">${body}</div></li>`;
      }
      if (m.kind === "parallel") {
        const group = innerGroup(g, {
          to: m.fanOut.messages[0].from,
          fanOut: m.fanOut,
        });
        return `<li><strong>${step} · ${esc(m.label || m.id)}</strong>${group}</li>`;
      }
      const reply = messages[i + 1];
      return `<li><strong>${step} · ${esc(m.label || m.id)}</strong><div class="step-call">${participant(g.byId.get(m.from))}<span>→ ${esc(m.operation)} →</span>${participant(g.byId.get(m.to))}</div>${callPolicy(m)}<small>↩ ${esc(reply.label || reply.id)}</small></li>`;
    })
    .join("");
  return `<ol class="ordered-flow">${rows}</ol>`;
}
function innerGroup(g, call) {
  const owner = g.byId.get(call.to);
  const children = call.fanOut.messages;
  const branches = children
    .map((m, i) => {
      if (i % 2) return "";
      const recipient = g.byId.get(m.to),
        reply = children[i + 1];
      return `<div class="fan-branch"><button data-act="participant:${recipient.idx}"><b>${esc(recipient.name)}</b><span>→ ${esc(m.operation)}${m.label ? " · " + esc(m.label) : ""}</span></button>
 ${callPolicy(m)}${m.fanOut ? innerGroup(g, m) : m.sequence ? orderedView(g, m.sequence.messages) : ""}
 <button class="fan-return" data-act="participant:${owner.idx}">↩ ${esc(reply.label || reply.id)}</button></div>`;
    })
    .join("");
  return `<section class="fan-group"><strong>${esc(owner.name)} · Parallel</strong><div class="fan-branches">${branches}</div><small>Join all · ${children.length / 2} replies</small></section>`;
}
export function sequence(g, scenario, actors) {
  if (
    scenario.messages.some((m) => ["parallel", "alt", "loop"].includes(m.kind))
  )
    return orderedView(g, scenario.messages);
  if (scenario.parallel)
    return (
      "<h3>Parallel · Wait for all branches</h3>" +
      scenario.messages
        .map((_, i) =>
          i % 2
            ? ""
            : sequence(g, { messages: scenario.messages.slice(i, i + 2) }),
        )
        .join("")
    );
  const ids = actors ?? [
    ...new Set(scenario.messages.flatMap((m) => [m.from, m.to])),
  ];
  const index = new Map(ids.map((id, i) => [id, i]));
  const names = ids.map((id) => g.byId.get(id));
  const heading = names.map(participant).join("");
  const lines = ids
    .map(
      (_, i) =>
        '<span class="life" style="left:' +
        ((i + 0.5) * 100) / ids.length +
        '%"></span>',
    )
    .join("");
  const rows = scenario.messages
    .map((m, i) => {
      const a = index.get(m.from),
        b = index.get(m.to);
      const left = ((Math.min(a, b) + 0.5) * 100) / ids.length,
        width = (Math.abs(b - a) * 100) / ids.length;
      const caption =
        m.caption ??
        (m.kind === "reply"
          ? m.label || "Reply to " + m.replyTo
          : m.operation + (m.label ? " · " + m.label : ""));
      const title =
        names[a].name +
        " → " +
        names[b].name +
        " · " +
        m.kind +
        " · " +
        caption;
      return (
        '<div class="exchange"><button class="message ' +
        (m.kind === "reply"
          ? "reply"
          : m.kind === "signal"
            ? "signal"
            : "call") +
        (a > b ? " reverse" : "") +
        (m.difference ? " difference" : "") +
        '" data-act="participant:' +
        names[b].idx +
        '" aria-label="' +
        esc(title) +
        '" title="' +
        esc(title) +
        '" style="margin-left:' +
        left +
        "%;width:" +
        width +
        '%"><span><b>' +
        esc(m.number ?? i + 1) +
        "</b> " +
        esc(caption) +
        "</span></button></div>" +
        callPolicy(m) +
        (m.fanOut
          ? innerGroup(g, m)
          : m.sequence
            ? orderedView(g, m.sequence.messages)
            : "")
      );
    })
    .join("");
  return (
    '<div class="sequence" style="--actors:' +
    ids.length +
    '"><div class="lifelines">' +
    heading +
    '</div><div class="timeline">' +
    lines +
    rows +
    '</div></div><p class="diagram-key">Filled arrows show calls. Dashed arrows show replies. Solid open arrows show signals. Select a message to inspect its recipient.</p>'
  );
}
export function behavior(b) {
  const byId = new Map(b.steps.map((v, i) => [v.id, i]));
  return (
    '<div class="steps">' +
    b.steps
      .map(
        (v) =>
          '<section class="uml-step" tabindex="-1"><h3>' +
          (v.id === b.initial ? '<span class="start">● Initial</span> ' : "") +
          esc(v.title) +
          "</h3>" +
          ((v.next ?? [])
            .map((t) =>
              btn(
                "transition:" + byId.get(t.to),
                t.event +
                  (t.guard ? " [" + t.guard + "]" : "") +
                  " → " +
                  b.steps[byId.get(t.to)].title,
                "",
                "transition",
              ),
            )
            .join("") || "<small>End</small>") +
          "</section>",
      )
      .join("") +
    "</div>"
  );
}
function entities(list) {
  return (
    '<div class="steps">' +
    list
      .map(
        (v) =>
          '<section class="uml-type"><h3>' +
          esc(v.name) +
          "</h3>" +
          (v.fields ?? [])
            .map(
              (f) =>
                "<div>" +
                esc(f.name) +
                " <code>" +
                esc(f.type) +
                "</code>" +
                (f.unique ? " <small>unique</small>" : "") +
                "</div>",
            )
            .join("") +
          (v.belongsTo ?? [])
            .map((t) => "<footer>belongs to → " + esc(t) + "</footer>")
            .join("") +
          "</section>",
      )
      .join("") +
    "</div>"
  );
}
function deployment(list) {
  return (
    '<div class="steps">' +
    list
      .map(
        (d) =>
          '<section class="host-node"><small>' +
          esc(d.environment) +
          "</small><h3>«node» " +
          esc(d.host) +
          "</h3><div>«artifact» " +
          esc(d.artifact) +
          "</div></section>",
      )
      .join("") +
    "</div>"
  );
}
export function renderSheet(g, id, sheet) {
  const { node, value } = sheet;
  const body =
    id === "sequence"
      ? sequence(g, value)
      : id === "classes"
        ? entities(value)
        : id === "deployment"
          ? deployment(value)
          : behavior(value);
  return (
    '<div class="sheet"><div class="sheet-title"><h2>' +
    esc(id === "sequence" ? value.title : node.label) +
    "</h2>" +
    participant(node) +
    "</div>" +
    body +
    "</div>"
  );
}
export const sheetStyles = `

.execution .trace-events{margin-top:12px}
.execution .state-picker{max-width:100%;padding:7px;border:1px solid var(--line);border-radius:7px;background:white;color:inherit}
.state-pane{min-width:0}
.state-tools{display:flex;align-items:center;gap:5px;margin-bottom:8px;font-size:12px;flex-wrap:wrap}
.state-tools output{width:40px;text-align:center}
.state-tools button{color:var(--accent);background:white;border:1px solid var(--line);border-radius:7px;padding:6px 9px}
.state-tools button:hover{background:var(--tint)}
.state-stage{display:grid;grid-template-columns:minmax(0,1fr) minmax(228px,29%);gap:15px;margin:16px auto}
.state-board,.state-stage aside{min-width:0;overflow:auto;max-height:70vh;background:white;border:1px solid var(--line);border-radius:12px;padding:12px}
.state-board{background:radial-gradient(#dce2ec 0.8px,transparent 1px) 0 0/16px 16px,#f7f9fc}
.state-stage aside button{display:block;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;padding:10px;color:#304865;border-bottom:1px solid #eaeef6}
.state-stage aside button:hover{background:var(--tint)}
.state-stage aside small{display:block;color:var(--dim);margin-top:4px;line-height:1.45}
.steps.routed .current{border:2px solid #6459cd;background:#efedff}
.steps.routed .action{border-radius:30px}
.steps.routed :is(.decision,.merge){background:#fff7df;border-color:#debf6c;color:#785317}
.steps.routed :is(.fork,.join){border-width:6px 0;border-color:#334863;border-radius:3px}
.steps.routed .final{border:4px double #475674}
.activity-path{max-width:880px;margin:0 auto;text-align:center;font-size:13px;line-height:1.5}
.activity-path>.rollback{text-align:left}
.flow-stack{display:grid;justify-items:center;gap:26px;padding:26px 0;min-width:0}
.flow-stack>*{position:relative;min-width:0;width:100%}
.flow-stack>*:before{content:"↓";position:absolute;top:-25px;left:50%;color:#7162c5;font-size:16px}
.flow-action{display:grid;justify-items:center;align-content:center;gap:4px;min-width:0;max-width:365px;margin:auto;background:white;border:1px solid #c8d1e3;border-radius:28px;padding:10px 14px;box-shadow:0 2px 6px #132c5009}
.flow-link{color:var(--accent);font-size:12px;white-space:normal;overflow-wrap:anywhere;max-width:100%;padding:5px}
.flow-link:hover{text-decoration:underline}
.flow-lanes,.flow-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:10px;padding:12px 0;margin:6px 0}
.flow-lanes{border-block:5px solid #324864}
.flow-lane{min-width:0;padding:6px}
.flow-loop,.flow-choice{padding:12px;border:1px solid #d7d5f1;background:#f2f1fc;border-radius:12px}
.flow-loop details,.flow-options>div{padding:10px;background:white;border-radius:9px;min-width:0;margin-top:8px}
.flow-loop .iteration-outcomes:not(:empty){justify-content:center;margin:6px 0}.flow-loop summary{cursor:pointer;color:#504699}
.flow-choice{color:#674f24;background:#fff8e6;border-color:#e6d3a7}
.flow-options>div{color:#304865}
.flow-options .bypassed{color:var(--dim);align-self:start;background:transparent}
.flow-options small{display:block}
.flow-badge{display:inline-block;font-size:12px;padding:3px 9px;border-radius:10px}
.flow-badge.good{color:#196454;background:#e0f5ed}
.flow-badge.bad{color:#a63946;background:#ffe7ec}
.flow-badge.idle{color:#605a7d;background:#efedf9}
@container(max-width:700px){.state-stage{grid-template-columns:1fr}.state-stage aside{max-height:240px}.state-board{max-height:55vh}.flow-choice,.flow-loop,.flow-loop details,.flow-options>div{padding:6px}.flow-action{padding:8px}}
#content.authored{background:#f7f9fc;overflow:auto}
.sheet{padding:clamp(12px,3vw,32px);max-width:1250px;margin:auto;color:#253750;overflow-wrap:anywhere}
.sheet-title{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:24px}
.sheet-title h2{font-size:19px;margin:0}
.participant{display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.4;text-align:center;background:white;border:1px solid #c9d6e5;color:#304865;font-weight:600;padding:12px 8px;border-radius:8px}
.sheet-title .participant{color:var(--accent);background:var(--tint);border:0;padding:6px 10px;font-size:12px}
.sequence{min-width:calc(var(--actors) * 170px);background:white;border:1px solid #dbe2ee;border-radius:12px;padding:20px 0}
.lifelines{display:grid;grid-template-columns:repeat(var(--actors),minmax(0,1fr));position:sticky;top:0;z-index:2;background:white}
.lifelines button{margin:0 8px}



.control-kind{display:inline-block;font-size:11px;font-weight:600;color:#5144ad;background:#edeaff;padding:4px 8px;border-radius:6px;margin-left:10px}
.auth-control{display:grid;gap:8px;margin-top:10px}
.auth-control>section{padding:10px 8px 2px;border-radius:9px;background:#f7f6ff;color:#5848a6;border:1px solid #dedaf7}
.auth-control .ordered-flow>li{color:#253750}
.ordered-flow{list-style:none;display:grid;gap:20px;margin:0;padding:12px;min-width:0;font-size:13px;text-align:left}
.ordered-flow>li{border:1px solid #dfe3f2;border-radius:9px;padding:12px;background:white;position:relative;min-width:0;overflow-wrap:anywhere}
.ordered-flow>li+li:before{content:"↓";position:absolute;top:-21px;left:50%;color:#7162c5;line-height:19px}
.ordered-flow .step-call{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;margin:7px 0;color:#5b49bf}
.ordered-flow .step-call button{display:inline-block;width:auto;max-width:100%;white-space:normal;font-size:12px;background:#f3f1ff;color:#423284;padding:5px 9px;border-radius:6px}
.ordered-flow small{font-size:11px;color:#147868}
.ordered-flow .ordered-flow{padding:6px;font-size:12px}
.ordered-flow .ordered-flow>li{padding:8px}
.ordered-flow .fan-group{margin:8px 0 0}
.ordered-flow .fan-branches:has(.ordered-flow){grid-template-columns:1fr}
.fan-group{position:relative;margin:14px 10px 0;padding:10px;border:1px solid #d4cffa;border-radius:10px;background:#f7f6ff;font-size:12px;color:#5743a6;text-align:center;overflow-wrap:anywhere}
.fan-branches{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(125px,100%),1fr));gap:8px;margin:8px 0}
.fan-branch{border:1px solid var(--line);border-radius:8px;background:white;min-width:0}
.fan-branch button{display:grid;width:100%;gap:4px;justify-items:center;padding:8px 4px;font-size:12px;white-space:normal;color:var(--accent)}
.fan-branch button:hover{background:#ebe8ff}
.fan-branch .fan-return{color:#087864;border-top:1px dashed var(--line)}
.fan-branch .fan-group{margin:4px;padding:4px}
.fan-group small{font-size:11px}
.timeline{position:relative;padding:20px 0 34px}
.life{position:absolute;top:0;bottom:0;border-left:1.5px dashed #a2b3cb}
.message{display:block;position:relative;padding:18px 8px 9px;border-bottom:2px solid currentColor;white-space:normal;line-height:1.5;color:#5241b0;font-size:13px;text-align:center;border-radius:0}
.message span{background:#fff;padding:3px 5px;box-decoration-break:clone}
.message b{font-size:11px;background:var(--tint);border-radius:4px;padding:2px 5px}
.message.reply{border-bottom-style:dashed;color:#08746b}
.message.reply b{background:#dff6ef}
.message:after{content:"";position:absolute;bottom:-6px;right:0;border:5px solid transparent;border-left:10px solid currentColor;border-right:0}
.message.reply:after,.message.signal:after{width:8px;height:8px;bottom:-6px;right:1px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg)}
.message.reverse:after{right:auto;left:1px;transform:rotate(180deg)}
.message.reverse.reply:after,.message.reverse.signal:after{transform:rotate(225deg)}
.message:hover,.participant:hover,.transition:hover{background:var(--tint)}
.diagram-key{color:var(--dim);font-size:12px;line-height:1.6}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:23px;align-items:start}
.steps section{border-radius:14px;padding:16px;border:1px solid #b5c5d9;background:white;box-shadow:0 3px 9px #132c5010}
.steps h3{margin:0;font-size:15px}
.steps .uml-type{border-radius:2px;padding:0}
.uml-type h3,.uml-type footer{background:var(--pale);padding:12px}
.uml-type div{padding:8px 12px;border-top:1px solid var(--line)}
.steps .host-node{border-radius:3px;box-shadow:5px -5px #d0dae8}
.host-node div,.transition{padding:12px;margin-top:12px;border-radius:8px;background:var(--pale);display:block;width:100%;text-align:left;white-space:normal;line-height:1.5}
.transition{color:var(--accent)}
.steps.routed{position:relative;margin:auto;display:block}
.routed .uml-step,.routed .transition{position:absolute;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;margin:0;line-height:1.35;padding:5px}
.routed .transition{background:#f7f9fc;color:#4c4197;font-size:13px}
.routed .transition:hover{background:var(--tint)}
.routed .start{margin:0 0 4px}
.uml-step:focus{outline:2px solid var(--accent)}
.start{color:#08746b;font-size:12px;margin-right:8px}
.steps small{color:var(--dim);display:inline-block;margin:6px 0}
@media(max-width:600px){.sequence{min-width:calc(var(--actors) * 110px)}.lifelines button{font-size:12px;margin:0 4px}.message{font-size:12px}.sheet{width:max-content;min-width:100%;max-width:100%}.diagram-key,.sheet-title{max-width:calc(100vw - 40px)}}
`;
