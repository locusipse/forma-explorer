// Operator-side only. Never accept an endpoint, executable or database from
// an imported trace. The browser cannot perform writes to the run store.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { interactions, list, show, snapshot } from "./centurion.mjs";

const [path, runId, requestId, decision, ...extra] = process.argv.slice(2);
const db = process.env.CENTURION_DATABASE;
if (
  !db ||
  !path ||
  !runId ||
  !requestId ||
  extra.length ||
  !["approve", "reject"].includes(decision)
)
  throw Error(
    "Set CENTURION_DATABASE and run node review-cleanup.mjs MAPPING RUN REQUEST approve|reject.",
  );
const mapping = JSON.parse(readFileSync(path, "utf8"));
const run = show(runId);
if (run.status !== "waiting_user" || run.root_run_id !== runId)
  throw Error("Root is no longer waiting for an operator.");
const data = snapshot(run, mapping, list());
const request = data?.events.find(
  (e) => e.type === "interaction.requested" && e.interaction === requestId,
);
if (
  !request ||
  !/^rollback\/.+\/review$/.test(request.key) ||
  data.events.some((e) => e.seq > request.seq && e.key)
)
  throw Error("Expected the current cleanup approval for this workflow.");
const pending = interactions("pending").find(
  (i) => i.id === requestId && i.run_id === runId && i.type === "approval",
);
if (!pending) throw Error("Cleanup approval no longer pending.");
const reply = JSON.parse(
  execFileSync(
    process.env.CENTURION_BIN || "centurion",
    [
      "--database",
      db,
      "--daemon",
      "never",
      "--json",
      "interaction",
      "answer",
      requestId,
      decision,
    ],
    { encoding: "utf8" },
  ),
);
if (
  reply.id !== requestId ||
  reply.run_id !== runId ||
  reply.outcome !== "answered"
)
  throw Error("Decision not confirmed. Refresh the run before continuing.");
console.log("Recorded", decision, "for", request.key, "on", runId);
