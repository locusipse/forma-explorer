import { esc } from "@locusipse/ui-framework";
import { compare } from "./observation.js";
import { transitionCoverage } from "./conformance.js";

export function productReport(g, observations) {
  const groups = new Map(),
    seen = new Set();
  let excluded = 0;
  for (const data of observations) {
    const binding = data?.mapping?.stateMachine;
    if (!binding || seen.has(data.run?.id)) continue;
    const node = g.byId.get(binding.owner);
    let family;
    try {
      family = compare(
        g,
        { machine: true, node, value: node.diagrams.stateMachine },
        data,
      );
    } catch {
      excluded++;
      continue;
    }
    const { id, workflow } = data.run;
    seen.add(id);
    const key = JSON.stringify([
      workflow.name,
      workflow.version,
      workflow.source_sha256,
      binding,
    ]);
    if (!groups.has(key))
      groups.set(key, {
        node,
        workflow,
        families: new Map(),
        paths: new Map(),
        runs: [],
      });
    const group = groups.get(key);
    group.families.set(id, family);
    for (const b of family.branches) group.paths.set(JSON.stringify(b.path), b);
    group.runs.push({
      id,
      live: family.live,
      issues: family.findings.length,
      status: data.run.status,
    });
  }
  const rows = [...groups.values()].map(
    ({ node, workflow, families, paths, runs }) => {
      const stats = [
        { model: families.values().next().value },
        ...paths.values(),
      ].map(({ model, path }) => {
        const { runs, covered, edges } = transitionCoverage(
          model,
          path,
          families,
        );
        return {
          title: path?.join(" / ") ?? "Parent",
          runs,
          covered,
          total: edges.length,
        };
      });
      return { node, workflow, runs, stats };
    },
  );
  return { rows, excluded };
}

export function reportPanel(g, observations) {
  const { rows, excluded } = productReport(g, observations);
  if (!rows.length && !excluded) return "";
  const all = rows.flatMap((r) => r.runs);
  return `<section class="conformance"><h2>Run conformance <span>${all.length} runs · ${all.filter((r) => r.live).length} live · ${all.filter((r) => r.issues).length} with deviations</span></h2>
 ${excluded ? `<p class="notice">${excluded} incompatible observations excluded</p>` : ""}
 <div class="home-grid">${rows
   .map(
     ({ node, workflow, runs, stats }) => `<article>
 <b>${esc(node.name)} · ${esc(workflow.name)} v${workflow.version}</b> <small>${esc(workflow.source_sha256.slice(0, 8))}</small>
 ${stats.map((s) => `<div class="stat"><span>${esc(s.title)}</span><b>${s.runs ? s.covered + "/" + s.total : "—"}</b><small>${s.runs} finished</small></div>`).join("")}
 <details data-group="${esc(node.id + workflow.source_sha256)}"><summary>Inspect runs (${runs.length})</summary>
 ${runs.map((r) => `<button class="textlink" data-act="audit:${node.idx}" data-root="${esc(r.id)}">${esc(r.id.slice(-8))} · ${esc(r.status)} · ${r.issues ? r.issues + " findings" : r.live ? "Matches so far" : "Matched"}</button>`).join("")}</details>
 </article>`,
   )
   .join("")}</div></section>`;
}
