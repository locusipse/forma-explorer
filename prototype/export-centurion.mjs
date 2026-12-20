// Usage: node export-centurion.mjs RUN_ID mapping.json > centurion-observation.json
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extract } from "./observation.js";
const [id, path] = process.argv.slice(2);
if (!id || !path || !/^[a-zA-Z0-9_-]+$/.test(id) || id.startsWith("-"))
  throw Error("Expected run ID and mapping file.");
const mapping = JSON.parse(readFileSync(path, "utf8"));
const read = (action) =>
  execFileSync(
    process.env.CENTURION_BIN || "centurion",
    ["run", action, id, "--daemon", "join", "--json"],
    {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
const run = JSON.parse(read("show"));
if (run.id !== id) throw Error("Run ID did not match.");
const history = read("history")
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line));
process.stdout.write(
  JSON.stringify(extract(run, history, mapping), null, 2) + "\n",
);
