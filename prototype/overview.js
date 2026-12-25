import { esc, row, icon, btn } from "@locusipse/ui-framework";
export const styles = `
#content.home{overflow:auto;background:var(--pale);padding:clamp(14px,3vw,36px)}
.home-inner{max-width:1100px;margin:auto;display:grid;gap:18px}
.home-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:16px;align-items:stretch}
.home section,.home-summary{border:1px solid var(--line);border-radius:12px;background:white;padding:16px;min-width:0}
.home-summary{background:linear-gradient(115deg,#efecff,#fff);display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.home-summary p{flex:1 1 240px;color:#40385e;line-height:1.6;margin:0;overflow-wrap:anywhere;white-space:pre-line}
.home h2{display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:15px}
.home h2 span{font-size:12px;color:var(--dim);margin-left:auto}
.home h2 svg{color:var(--accent)}
#report{display:grid;gap:16px}
.conformance article{border:1px solid var(--line);border-radius:10px;padding:14px;overflow-wrap:anywhere}
.conformance small{color:var(--dim)}
.conformance .stat{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}
.conformance summary{cursor:pointer;margin-top:12px;color:var(--accent)}
.conformance .textlink,.home .drift .textlink{display:block;white-space:normal;height:auto;text-align:left;overflow-wrap:anywhere;padding:8px 0}.home .row{text-align:left;width:100%}
.home .row small{white-space:normal}
.home .muted,.load-state{padding:12px;color:var(--dim);line-height:1.5}
.home .notice{padding:12px;border-radius:8px;background:#fff4da;color:#744800}
#navcontent .branch{display:flex;align-items:center}
#navcontent .branch .treeitem{min-width:0;overflow:hidden}
#head .views{overflow-x:auto;scrollbar-width:thin}
#head .views button{flex:none}
@media(max-width:720px){.home-grid{grid-template-columns:minmax(0,1fr)}.home section{padding:12px}.compare{display:none}}
`;
export function overview(g, notice, kindIcon) {
  const health = g.nodes.filter((n) =>
    ["fail", "stale"].includes(n.evals.status),
  );
  const section = (title, symbol, items, sub, empty) =>
    `<section><h2>${icon(symbol, 18)}${title}<span>${items.length}</span></h2>` +
    (items
      .map((v) =>
        row(
          (v.kind === "feature" ? "thread:" : "focus:") + v.idx,
          kindIcon(v),
          v.name,
          sub(v),
          "",
          icon("ChevronRight", 14),
        ),
      )
      .join("") || "<div class=muted>" + empty + "</div>") +
    "</section>";
  const status = (v) =>
    [
      v.kind,
      v.evals.total ? v.evals.status : "no checks",
      v.inside?.failing?.length
        ? v.inside.failing.length + " failing inside"
        : v.inside?.stale?.length
          ? v.inside.stale_failing?.length
            ? "stale failure inside"
            : "stale inside"
          : "",
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    '<div class="home-inner">' +
    (notice ? "<div class=notice role=status>" + esc(notice) + "</div>" : "") +
    "<div class=home-summary><p id=intent>Loading product description…</p>" +
    btn("view:Guide", "Read guide", "BookOpen", "border") +
    "</div>" +
    (!g.nodes.length ? "<p>No architecture nodes yet.</p>" : "") +
    // Recorded runs are of the served project, not of a linked one.
    (g.project
      ? ""
      : g.nodes.some((n) => n.diagrams?.stateMachine)
        ? '<div id="report"></div>'
        : btn("report", "Compare architecture", "Activity", "border")) +
    "<div class=home-grid>" +
    section(
      "Architecture",
      "Boxes",
      g.tree.children(),
      status,
      "No systems or external dependencies.",
    ) +
    section(
      "Features",
      "Zap",
      g.features,
      (v) => "Trace feature · " + (v.system || v.name),
      "No features defined.",
    ) +
    section(
      "Open questions and proposals",
      "CircleHelp",
      g.records.filter((v) => v.kind !== "decision" && v.status === "open"),
      (v) => v.kind,
      "No open records.",
    ) +
    section(
      "Evaluation alerts",
      "Activity",
      health,
      (v) =>
        v.evals.status +
        (v.evals.counts?.stale_fail ? " · previously failed" : ""),
      "No failed or stale checks. " +
        g.nodes.filter((n) => n.evals.total && n.evals.status === "unknown")
          .length +
        " nodes with unknown results.",
    ) +
    "</div></div>"
  );
}
