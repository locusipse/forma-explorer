import { readFileSync } from "node:fs";
import { hasChildren, list, snapshot, show } from "./centurion.mjs";
const [id, path] = process.argv.slice(2);
const mapping = JSON.parse(readFileSync(path, "utf8"));
const run = show(id);
const runs = hasChildren(mapping) ? list() : [];
const data = snapshot(run, mapping, runs);
if (!data) throw Error("Workflow source or version differs from the mapping.");
process.stdout.write(JSON.stringify(data, null, 2) + "\n");
