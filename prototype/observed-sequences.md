# Observed sequences from Centurion

## Recommendation

Start with a read-only import of one settled run, produced by a small adapter on the Centurion side. Compare it alongside one authored scenario. Keep observations out of Forma manifests and out of the graph hash. A run may cover several scenarios or only part of one.

## Available evidence

- Centurion Explorer's `src/prototype.ts` reads `run.get` and follows `run.follow` from a sequence cursor. It checks completeness against the last event sequence. Use raw events before the stage projection. The stage view groups retries and loses intermediate detail.
- Explorer's `src/stream.ts` and `src/server.ts` already bridge that feed to `GET /runs/:id/events?after=N` and resume through Last-Event-ID. Reuse the cursor semantics for a later live adapter. A separate browser origin should not need direct access to a daemon socket or a new permissive cross-origin policy.
- The engine's `src/store/activity.cpp` records the run, sequence, command key and activity ID for scheduled and completed events. Both may have an empty causation ID. Scheduling indicates requested work. Completion indicates an activity outcome. Neither proves a specific internal service call.
- `run.effects` can supply recorded capability calls for an activity. Treat these as supplementary evidence only where explicitly mapped. Child runs have their own sequence space. Preserve parent and item keys when available.

## Minimal import contract

Pin the workflow definition and version to a Forma product ID, graph hash, feature ID and scenario ID. Explicitly map command keys or recorded capabilities to sender, receiver and operation. A repeated operation may need an occurrence key or an authored message ID. Reject unknown IDs and mismatched revisions for comparison. Keep unmatched events visible in the original run.

Keep the run ID, per-run sequence number, event kind, optional activity and attempt IDs, command key, source event reference and available causal links. Strip prompts, raw payloads, outputs and credentials. Reconstruct observations using only this allowlist. Retain a link to the original event for investigation.

Deduplicate on run ID and sequence. Mark gaps and incomplete histories. Group retries under the same activity while retaining distinct attempts. Correlate completion with the scheduled activity by ID. Display failures and cancellations explicitly. Preserve concurrent intervals and avoid inferring a causal chain between siblings from adjacent sequence numbers. A deeper service-to-service sequence needs instrumentation or trace spans with explicit parentage.

## Acceptance for a first importer

1. Replay a settled run and map a single scheduled activity and its completion to a call and reply. Replaying the same page produces no duplicate messages.
2. Run the overlapping activities and retry case in Centurion Explorer's `test/stages.test.mjs`. Keep both branches, the retry and the join. Do not force this into the synchronous stack used by authored scenarios.
3. Exercise a missing event, cancelled activity, child run and unmapped command. Distinguish unknown evidence from a confirmed mismatch.
4. Compare only mapped evidence at the matching revision. Keep the source run inspectable and verify the export contains no raw payload fields.
