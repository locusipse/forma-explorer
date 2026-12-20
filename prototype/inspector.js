import { btn, esc, field, label, cap } from "@locusipse/ui-framework";

const display = (value) =>
  esc(typeof value === "string" ? value : JSON.stringify(value));
const line = (name, value) =>
  value == null || value === ""
    ? ""
    : "<p><strong>" + esc(name) + "</strong> " + display(value) + "</p>";
function terms(obj) {
  return (
    ["given", "when", "then", "takes", "gives", "fails", "promises"]
      .map((key) =>
        [obj[key] ?? []]
          .flat()
          .map((v) => line(cap(key), v))
          .join(""),
      )
      .join("") +
    (obj.budgets ?? [])
      .map((b) => line("Budget", b.text + " under " + b.under))
      .join("")
  );
}
function provider(g, d) {
  const v = g.byId.get(d.provider);
  return (
    (v
      ? btn("focus:" + v.idx, v.name, "Box", "textlink")
      : esc(d.provider_name || "")) +
    (d.uses ?? [])
      .map((u) => line("Uses", u.name + (u.access ? " · " + u.access : "")))
      .join("") +
    (d.exposes ?? []).map((x) => line("Exposes", x.name) + terms(x)).join("")
  );
}
function issues(g, n) {
  const inside = n.inside ?? {};
  const failures = new Set(inside.failing),
    stale = new Set(inside.stale),
    prior = new Set(inside.stale_failing);
  const names = [...new Set([...failures, ...prior, ...stale])];
  if (!names.length) return "";
  return (
    label("Inside this scope · " + names.length) +
    names
      .map((name) => {
        const v = g.byName.get(name);
        const status = [
          failures.has(name) && "Failing",
          prior.has(name) ? "Stale failure" : stale.has(name) && "Stale",
        ]
          .filter(Boolean)
          .join(" · ");
        return v
          ? btn("checks:" + v.idx, status + " — " + name, "", "textlink wide")
          : line(status, name);
      })
      .join("")
  );
}
export function metadata(g, n) {
  const v = n.source;
  const rows = {
    Name: n.name,
    Class: v.class,
    State: v.state,
    Pattern: [v.pattern, v.pattern_version].filter(Boolean).join(" · "),
    Audience: v.audience,
    Source: v.file && v.file + (v.line ? ":" + v.line : ""),
  };
  return (
    field(
      "Evaluations",
      btn(
        "tab:Checks",
        n.evals.total
          ? n.evals.total +
              " · " +
              n.evals.status +
              (n.evals.counts?.stale_fail ? " · previously failed" : "")
          : "No checks",
        "",
        "textlink",
      ),
    ) +
    issues(g, n) +
    Object.entries(rows)
      .filter(([, value]) => value)
      .map(([key, value]) => field(key, display(value)))
      .join("")
  );
}
export function panel(g, n, evals, checks) {
  const providers = new Set(evals.map((e) => e.detail?.provider));
  const requires = (g.from.get(n.id) ?? []).filter(
    (e) => e.kind === "requires" && !providers.has(e.to),
  );
  return (
    (checks
      ? label("Direct checks · " + evals.length)
      : label("Intent") +
        "<p>" +
        esc(n.source.intent || "No intent recorded.") +
        "</p>" +
        requires
          .map((e) => provider(g, { provider: e.to, uses: e.uses }))
          .join("")) +
    (evals.length
      ? evals
          .map((e) => {
            const d = e.detail ?? {};
            const status = e.status || "unknown";
            const tone = e.stale
              ? "stale"
              : status === "fail"
                ? "fail"
                : status === "pass"
                  ? "pass"
                  : "";
            return (
              '<section class="check">' +
              label(e.kind) +
              (checks
                ? '<b class="outcome ' +
                  tone +
                  '">' +
                  (e.stale ? "Stale · " : "") +
                  esc(status) +
                  "</b>"
                : "") +
              "<p>" +
              esc(e.text || "") +
              "</p>" +
              line("Subject", e.subject) +
              line("Under", e.under) +
              (checks
                ? line("Result", e.result?.detail) +
                  line("Measured", e.result?.measured) +
                  line(
                    "Source",
                    e.file && e.file + (e.line ? ":" + e.line : ""),
                  )
                : terms(d) + provider(g, d)) +
              "</section>"
            );
          })
          .join("")
      : "<p>No checks defined here.</p>") +
    (checks
      ? issues(g, n)
      : btn("tab:Checks", "View check results", "", "border wide"))
  );
}
export function healthStyles(nodes) {
  return nodes
    .map((v) => {
      const tag =
        v.evals?.counts?.fail || v.evals?.status === "fail"
          ? "Fail"
          : v.inside?.failing?.length
            ? "Fail inside"
            : v.evals?.counts?.stale || v.evals?.status === "stale"
              ? v.evals.counts?.stale_fail
                ? "Stale · failed before"
                : "Stale"
              : v.inside?.stale?.length
                ? v.inside.stale_failing?.length
                  ? "Stale failure inside"
                  : "Stale inside"
                : v.flagged
                  ? "Flagged"
                  : "";
      return tag
        ? '.card[data-id="' +
            v.idx +
            '"]::after{content:"' +
            tag +
            '";position:absolute;right:5px;bottom:3px;padding:1px 5px;background:' +
            (tag.startsWith("Fail") ? "#a52c44" : "#875109") +
            ";color:white;border-radius:5px;font-size:11px}"
        : "";
    })
    .join("");
}
export const inspectorStyles = `
#inspect>.views{flex-wrap:wrap;gap:4px;padding:0 10px}
#inspect>.views button{padding-inline:5px;font-size:12px}
#body{overflow-wrap:anywhere}
.check{background:var(--pale);padding:10px 12px;border-radius:10px;margin:10px 0}
.check p{white-space:pre-wrap;margin:7px 0;line-height:1.5}
.check>:first-child{margin-top:0}
.outcome{color:#565568;font-size:12px}
.outcome.fail{color:#a52c44}.outcome.stale{color:#875109}.outcome.pass{color:#16664a}
`;
