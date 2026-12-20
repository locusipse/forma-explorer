import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { list, snapshot } from "./centurion.mjs";
const [path, dir, watch] = process.argv.slice(2);
const mapping = JSON.parse(readFileSync(path, "utf8"));
const target = join(dir, "centurion-runs.json");
const cache = new Map();
let previous;
function refresh() {
  const runs = list();
  const roots = runs
    .filter(
      (r) =>
        r.root_run_id === r.id &&
        ["completed", "failed", "cancelled", "nondeterministic"].includes(
          r.status,
        ),
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 100);
  const result = [];
  for (const r of roots) {
    try {
      if (!cache.has(r.id)) cache.set(r.id, snapshot(r, mapping, runs));
      const data = cache.get(r.id);
      if (data) result.push(data);
      if (result.length === 20) break;
    } catch (err) {
      console.warn(r.id, err.message);
    }
  }
  for (const id of cache.keys())
    if (!roots.some((r) => r.id === id)) cache.delete(id);
  const json = JSON.stringify({ runs: result });
  if (json === previous) return;
  const tmp = target + "." + process.pid;
  writeFileSync(tmp, json, { mode: 0o600, flag: "wx" });
  renameSync(tmp, target);
  previous = json;
  console.log(result.length, "matching runs");
}
refresh();
if (watch === "--watch")
  setInterval(() => {
    try {
      refresh();
    } catch (err) {
      console.warn(err.message);
    }
  }, 4000);
