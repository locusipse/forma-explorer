import { execFileSync } from "node:child_process";
import { extract } from "./observation.js";
function readCommand(...args) {
  const db = process.env.CENTURION_DATABASE;
  return execFileSync(
    process.env.CENTURION_BIN || "centurion",
    [...(db ? ["--database", db] : []), "--daemon", "join", "--json", ...args],
    {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
}
const read = (...args) => readCommand("run", ...args);
export const interactions = (status) =>
  JSON.parse(readCommand("interaction", "list", "--status", status));
export const list = () => JSON.parse(read("list", "--all"));
function checkId(id) {
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(id)) throw Error("Invalid run ID.");
}
export function show(id) {
  checkId(id);
  const run = JSON.parse(read("show", id));
  if (run.id !== id) throw Error("Run ID did not match.");
  return run;
}
function history(id) {
  checkId(id);
  return read("history", id)
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
}
export const hasChildren = (mapping) =>
  mapping.group ||
  mapping.bindings?.some((r) => ["group", "alt", "loop"].includes(r.type));
export function snapshot(run, mapping, runs) {
  const events = history(run.id);
  const wf = events[0]?.payload?.workflow;
  if (
    !["name", "version", "source_sha256"].every(
      (k) => wf?.[k] === mapping.workflow[k],
    )
  )
    return null;
  const children = hasChildren(mapping)
    ? runs
        .filter((r) => r.root_run_id === run.id && r.id !== run.id)
        .map((r) => ({ run: r, history: history(r.id) }))
    : [];
  const data = extract(run, events, mapping, children);
  const answered = data.events.filter(
    (e) => e.type === "interaction.answered" && e.interaction,
  );
  if (answered.length) {
    const decisions = new Map(
      interactions("answered")
        .filter(
          (i) =>
            i.run_id === run.id &&
            i.type === "approval" &&
            ["approve", "reject"].includes(i.response),
        )
        .map((i) => [i.id, i.response]),
    );
    for (const event of answered)
      event.decision = decisions.get(event.interaction);
  }
  return data;
}
