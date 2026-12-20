import { active } from "./observation.js";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { list, snapshot } from "./centurion.mjs";
const [path, dir, ...flags] = process.argv.slice(2);
const option = (name) =>
  flags.includes(name)
    ? JSON.parse(readFileSync(flags[flags.indexOf(name) + 1], "utf8"))
    : undefined;
const graph = option("--snapshot");
const baseline = option("--baseline");
const mapping = JSON.parse(readFileSync(path, "utf8"));
if (
  graph &&
  (graph.hash !== mapping.graph ||
    graph.product.id !== mapping.product ||
    !graph.diagrams ||
    mapping.revisions?.length)
)
  throw Error(
    "Snapshot requires a matching diagram graph and one workflow pin.",
  );
if (
  baseline &&
  (baseline.graph?.product?.id !== mapping.product ||
    !Array.isArray(baseline.runs))
)
  throw Error("Invalid product baseline.");
const target = join(
  dir,
  graph ? "centurion-baseline.json" : "centurion-runs.json",
);
const cache = new Map();
let previous;
function refresh() {
  const runs = list();
  const families = new Map();
  for (const r of runs) {
    if (!families.has(r.root_run_id)) families.set(r.root_run_id, []);
    families.get(r.root_run_id).push(r);
  }
  const roots = runs
    .filter((r) => r.root_run_id === r.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 100);
  const result = [];
  for (const r of roots) {
    try {
      const family = families.get(r.id);
      const cursor = JSON.stringify(
        family.map((v) => [v.id, v.status, v.last_event_sequence]),
      );
      if (cache.get(r.id)?.cursor !== cursor)
        cache.set(r.id, { cursor, data: snapshot(r, mapping, family) });
      const { data } = cache.get(r.id);
      if (data)
        result.push(
          active(data.run) ? { ...data, asOf: new Date().toISOString() } : data,
        );
    } catch (err) {
      // A history can advance between list and history reads. Keep the last
      // consistent snapshot until the next poll sees the complete cursor.
      if (cache.get(r.id)?.data) result.push(cache.get(r.id).data);
      console.warn(r.id, err.message);
    }
    if (result.length === 20) break;
  }
  for (const id of cache.keys())
    if (!roots.some((r) => r.id === id)) cache.delete(id);
  const json = JSON.stringify({ runs: result, graph, baseline });
  if (json === previous) return;
  const tmp = target + "." + process.pid;
  writeFileSync(tmp, json, { mode: 0o600, flag: "wx" });
  renameSync(tmp, target);
  if (!previous || JSON.parse(previous).runs.length !== result.length)
    console.log(result.length, "matching runs");
  previous = json;
}
refresh();
if (flags.includes("--watch"))
  setInterval(() => {
    try {
      refresh();
    } catch (err) {
      console.warn(err.message);
    }
  }, 1000);
