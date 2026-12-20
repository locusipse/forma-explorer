# Observed sequences from Centurion

## Compare a settled run

The prototype imports an observation into the open tab and compares it with the selected authored sequence. The mapping is an explicit assertion that these particular workflow commands implement the named messages. A match measures consistency with that mapping. It cannot prove that a service executed internally or that the invoice arithmetic was correct.

1. Open the graph with a diagram-aware Forma server. The invoice example lives under `prototype/examples/invoice`. Copy its graph to a temporary project before serving it to keep derived state out of the checkout.
2. Start with [the invoice mapping](examples/invoice/mapping.json). Set the product ID and hash from `/api/graph`, the feature ID and scenario ID from `/api/graph?diagrams=1`, and the workflow name, version and source SHA-256 from the reviewed source and workflow definition. Bind each synchronous call to one unique command key and its type. A timer binding also gives the expected requested duration in milliseconds. Review these against the source before importing.
3. Run the following in `prototype/` using the local Centurion CLI and its configured database. Set `CENTURION_BIN` if the binary is outside PATH.

```sh
node export-centurion.mjs "$RUN_ID" examples/invoice/mapping.json > observation.json
```

4. Open **Map → UML · Sequence**, select the matching scenario and choose **Import run**. Select either diagram's participant or message to inspect its graph node. Expand **Run history** to see the event numbers, timestamps and command keys. **Close comparison** returns to the authored scenario.
5. Imports stay in memory for this tab. After reload, a deep link can reopen a matching `centurion-observation.json` served beside the prototype page. Otherwise select the file again. Only place a filtered observation in an isolated local page directory intended for this purpose.

The export uses `centurion run show` and `centurion run history` in JSON mode. It retains a sequence of event metadata and the mapping. Raw payloads, activity inputs and outputs never go into the comparison. Review workflow names, command keys, mapping and identifiers before sharing a file. The importer checks consistency, not authenticity.

## Comparison rules

The run must be settled and its event history contiguous from the first through the last recorded sequence. A graph hash, product, feature, scenario, or workflow source mismatch blocks comparison. The importer keeps execution evidence separate from the graph revision.

A scheduled timer or activity is a call. A fired timer or a completed activity is its reply. Activity IDs must match. Compare scheduled timer durations against the mapping. Report the elapsed interval between recorded events separately. Engine bookkeeping is context. Other events, including retries and cancellations, remain visible for review. A repeated command, overlapping calls or an incomplete pair cannot silently pass as an ordinary synchronous interaction. Message counts compare positions in order, so an omitted message can affect later positions.

The current importer handles one settled run with unique keys and one linear scenario. A later adapter can use the stream below for child runs, attempt-level comparisons, repeated commands and concurrent fragments.

## Available evidence

- Centurion Explorer's `src/prototype.ts` reads `run.get` and follows `run.follow` from a sequence cursor. It checks completeness against the last event sequence. Use raw events before the stage projection. The stage view groups retries and loses intermediate detail.
- Explorer's `src/stream.ts` and `src/server.ts` already bridge that feed to `GET /runs/:id/events?after=N` and resume through Last-Event-ID. Reuse the cursor semantics for a later live adapter. A separate browser origin should not need direct access to a daemon socket or a new permissive cross-origin policy.
- The engine's `src/store/activity.cpp` records the run, sequence, command key and activity ID for scheduled and completed events. Both may have an empty causation ID. Scheduling indicates requested work. Completion indicates an activity outcome. Neither proves a specific internal service call.
- `run.effects` can supply recorded capability calls for an activity. Treat these as supplementary evidence only where explicitly mapped. Child runs have their own sequence space. Preserve parent and item keys when available.

## Future trace integration

Pin the workflow definition and version to a Forma product ID, graph hash, feature ID and scenario ID. Explicitly map command keys or recorded capabilities to sender, receiver and operation. A repeated operation may need an occurrence key or an authored message ID. Reject unknown IDs and mismatched revisions for comparison. Keep unmatched events visible in the original run.

Keep the run ID, per-run sequence number, event kind, optional activity and attempt IDs, command key, source event reference and available causal links. Strip prompts, raw payloads, outputs and credentials. Reconstruct observations using only this allowlist. Retain a link to the original event for investigation.

Deduplicate on run ID and sequence. Mark gaps and incomplete histories. Group retries under the same activity while retaining distinct attempts. Correlate completion with the scheduled activity by ID. Display failures and cancellations explicitly. Preserve concurrent intervals and avoid inferring a causal chain between siblings from adjacent sequence numbers. A deeper service-to-service sequence needs instrumentation or trace spans with explicit parentage.

## Checks for the live adapter

1. Replay a settled run and map a single scheduled activity and its completion to a call and reply. Replaying the same page produces no duplicate messages.
2. Run the overlapping activities and retry case in Centurion Explorer's `test/stages.test.mjs`. Keep both branches, the retry and the join. Do not force this into the synchronous stack used by authored scenarios.
3. Exercise a missing event, cancelled activity, child run and unmapped command. Distinguish unknown evidence from a confirmed mismatch.
4. Compare only mapped evidence at the matching revision. Keep the source run inspectable and verify the export contains no raw payload fields.
