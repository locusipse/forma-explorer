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

The export uses `centurion run show` and `centurion run history` in JSON mode. For a group it also reads `centurion run list --all` to locate child histories. It retains a sequence of event metadata and the mapping. Raw payloads, activity inputs and outputs never go into the comparison. Review workflow names, command keys, mapping and identifiers before sharing a file. The importer checks consistency, not authenticity.

## Comparison rules

Each run must have contiguous history through its current event cursor. Active runs may have open calls. A completed, failed or cancelled run must end with the corresponding event. A graph hash, product, feature, scenario, or workflow source mismatch blocks comparison. The importer keeps execution evidence separate from the graph revision.

A scheduled timer or activity is a call. A fired timer or a completed activity is its reply. Activity IDs must match. Compare scheduled timer durations against the mapping. Report the elapsed interval between recorded events separately. Engine bookkeeping is context. Other events, including retries and cancellations, remain visible for review. A repeated command, overlapping calls or an incomplete pair cannot silently pass as an ordinary synchronous interaction. Message counts compare positions in order, so an omitted message can affect later positions.

## Discover matching runs

Run the adapter from `prototype/` alongside a local Forma page server. Use a separate directory for pages. The adapter writes a filtered index there, so anyone with access to that page server can read the listed metadata. Keep databases, workflow bundles and raw exports outside it.

```sh
CENTURION_DATABASE="$DB" node discover-centurion.mjs examples/parallel/mapping.json "$PAGES" --watch
```

Omit `CENTURION_DATABASE` for the configured Centurion store. Without `--watch` the adapter writes one snapshot. With it, the CLI lists runs every second. The adapter checks the newest 100 active or terminal roots and publishes up to 20 matching observations in `centurion-runs.json`. The sequence view refreshes its **Centurion run** menu automatically. A new run leaves the current comparison in place. Use file import for older runs. The browser polls every two seconds while a sequence is open. The adapter re-reads histories when a root or descendant changes status or advances its event cursor. A stopped watcher leaves its last snapshot available. Check the displayed snapshot time on active runs. Imported files remain static.

## Parallel scenarios

See the [reproducible order verification workflow](examples/parallel/README.md). Author `parallel: true` on the scenario, with one adjacent call/reply pair per branch. Map one parent `group` command and one direct child `item` per call. The adapter checks the root workflow source. Centurion child start events identify the parent, group and item without a source hash. Review worker code separately. Each child maps to an activity, a timer or a group. A group has its own command key and bindings. To author a nested group, put `fanOut.messages` on the enclosing call. Each nested call originates at the enclosing receiver. Use the nested call IDs as `call` in the group bindings. Explorer orders the branches using the graph and checks that each authored call has exactly one binding. Old graphs without nested messages still support runtime-only groups. Matching uses parent run ID, group and item together. Histories with missing parents, cycles, duplicate items or event gaps are rejected.

See the [live example](examples/live/README.md) for nested fan-out, failure and cancellation. A striped bar marks outstanding work at the snapshot time. A failed branch can have successful siblings. Cancellation is observed independently for each run. Explorer has read-only access through the filtered index. Use Centurion to issue cancellation.

A clean match requires a concurrent request, a successful join with matching counts and a completed activity for each branch. Child histories have independent event numbers. A scheduled retry stays with its activity and adds no new authored call. The amber marker identifies the scheduling event. The offset is the requested delay to the retry target. Bars measure time from scheduling to completion, including queuing and backoff. Exact execution overlap and attempt start times require additional instrumentation.

## Mixed sequences

The [mixed workflow](examples/mixed/README.md) demonstrates a sequence containing a parallel step and a parallel branch containing its own sequence. Use an ordered list of adjacent call/reply pairs and `kind: "parallel"` steps. Each parallel step owns `fanOut.messages`. Branch calls may own `sequence.messages` to run several steps before replying.

Map a parallel step with its ID in `call`, `type: "group"`, the Centurion command in `key` and one binding per child. Use `type: "sequence"` and a child `item` for a branch with ordered steps. Its `bindings` use the child run's command keys. Each ordered list needs distinct keys. The adapter reads descendants for both root groups and embedded groups.

Explorer compares the parent event numbers for each request and resolution. A downstream schedule before a join shows **Order differs**. A later step with no evidence shows **Waiting** during execution and **Not reached** after failure or cancellation. Child event numbers are local to that child. A nested failure does not erase successful siblings.

## Choices and loops

The [order review example](examples/control/README.md) uses `kind: "alt"` with guarded `choice.cases` and `kind: "loop"` with a bounded `loop.messages` body. Declare the messages once in the graph. Map the choice with `type: "alt"`, a command prefix in `key` and a `cases` array of case IDs and bindings. Map the loop with `type: "loop"`, a prefix and body bindings.

Use slash-separated command paths. For instance, `route/review/assess` identifies the review case of route. Commands `lines/1/inspect` and `lines/1/record` belong to iteration one. Nested constructs extend the prefix. Scope command keys to their run. A parallel child starts its own command namespace.

Each path needs observable evidence. The comparison cannot prove the business condition evaluated correctly. Unknown or conflicting paths, iteration gaps, interleaving and out-of-range counts require review. A loop exit needs a later command or successful completion. A body that produces no observable events cannot establish its iteration count. Distinct iteration keys separate loop iterations from retries of an activity.

## Parallel checks inside a conditional loop

The [combined example](examples/combined/README.md) declares a loop over order lines, a choice inside the loop and a parallel group in the verification case. A successful line is recorded after its selected path. A failure or cancellation prevents finalization.

In the parent history, `lines/3/route/verify/checks` identifies the group for the third iteration. The first iteration uses `lines/1/route/verify/checks`. Both groups reuse the child item keys `catalog` and `pricing`. Each child history starts a fresh command namespace. Explorer resolves the child using its parent run, full group key and item. Expand the iteration and use **View history** to jump to that child. The collapsed row shows the chosen path and each branch outcome.

## Available evidence

- Centurion Explorer's `src/prototype.ts` reads `run.get` and follows `run.follow` from a sequence cursor. It checks completeness against the last event sequence. Use raw events before the stage projection. The stage view groups retries and loses intermediate detail.
- Explorer's `src/stream.ts` and `src/server.ts` already bridge that feed to `GET /runs/:id/events?after=N` and resume through Last-Event-ID. Reuse the cursor semantics for a later live adapter. A separate browser origin should not need direct access to a daemon socket or a new permissive cross-origin policy.
- The engine's `src/store/activity.cpp` records the run, sequence, command key and activity ID for scheduled and completed events. Both may have an empty causation ID. Scheduling indicates requested work. Completion indicates an activity outcome. Neither proves a specific internal service call.
- `run.effects` can supply recorded capability calls for an activity. Treat these as supplementary evidence only where explicitly mapped. Child runs have their own sequence space. Preserve parent and item keys when available.

## Future trace integration

Pin the workflow definition and version to a Forma product ID, graph hash, feature ID and scenario ID. Explicitly map command keys or recorded capabilities to sender, receiver and operation. A repeated operation may need an occurrence key or an authored message ID. Reject unknown IDs and mismatched revisions for comparison. Keep unmatched events visible in the original run.

Keep the run ID, per-run sequence number, event kind, optional activity and attempt IDs, command key, source event reference and available causal links. Strip prompts, raw payloads, outputs and credentials. Reconstruct observations using only this allowlist. Retain a link to the original event for investigation.

Deduplicate on run ID and sequence. Mark gaps and incomplete histories. Group retries under the same activity while retaining distinct attempts. Correlate completion with the scheduled activity by ID. Display failures and cancellations explicitly. Preserve concurrent intervals and avoid inferring a causal chain between siblings from adjacent sequence numbers. A deeper service-to-service sequence needs instrumentation or trace spans with explicit parentage.

## Retries and recovery

The [recovery workflow](examples/recovery/README.md) exercises repeated pricing checks and direct approvals. Bind a retriable call with `{"call":"approve","type":"activity","key":"approve","recoveryKey":"approve-backup"}`. Omit `recoveryKey` when the authored retry has no recovery operation. Use a distinct command key in the same scope. In the second iteration these keys resolve under `lines/2/route/direct/`. A parallel child uses its own run and local keys.

A retry keeps the primary activity ID. Each recorded attempt has a distinct attempt ID. Recovery requires a final failure at the declared limit followed by a separate activity with one attempt. Its completion supplies the original reply. An early fallback, a failed backup or cancellation cannot satisfy the exchange. Retry delays use the event timestamp and scheduled target. The comparison checks observed execution, so a first-attempt success cannot establish the configured maximum or prove that a fallback would run.

## Compensation after failure

On an authored leaf call, set `"compensate": "release"` to identify its undo operation. The [rollback example](examples/rollback/README.md) demonstrates a failed join, a later commit failure and a failure during cleanup.

For a compensable scenario, reserve the root command prefix `rollback/`. Schedule each automatic undo as a root activity using `rollback/<forward path>/<operation>`. The forward path includes selected case and iteration keys. When entering a child, prepend the group key and item to its local command path. For example, the catalog reservation uses `rollback/holds/catalog/reserve/release`.

Register completed exchanges once, using the original command path even after a successful fallback. Within each group, register siblings in authored order once the group settles. Undo in reverse order. The parent can undo a completed step inside a failed multi-step child. A failed single-call sibling contributes no reservation.

Explorer displays the forward result independently of cleanup. It checks the last forward failure or unsuccessful join, cleanup order, distinct activity and attempt IDs, and paired outcomes. An explicit negative check result is retained as a boolean without copying input or output bodies. A completed rollback leaves the workflow failed. Child-owned cleanup and rollback without an observable failure trigger remain outside this convention.

### Retry and resume cleanup

Add `"compensationPolicy": {"maxAttempts": 2, "manualRetry": true}` beside `compensate`. Automatic retries keep the activity ID and use distinct attempt IDs. The first attempt counts toward the limit. Only after the last failure may the workflow request approval at `<undo key>/review`. Rejecting leaves that operation outstanding. Approval permits one fresh activity at `<undo key>/resume`. The next cleanup starts only once the current decision and any approved attempt settle.

The [resume example](examples/resume/README.md) uses Centurion's durable interaction and replays the recorded prefix across daemon restarts. Discovery correlates the answered approval with its run and interaction ID via `interaction list --status answered`. The snapshot retains only the ID and approve or reject value for rollback approvals. Unverified decisions cannot demonstrate successful cleanup.

Explorer shows operator instructions and reads the resulting history. Use a trusted local mapping and inspect the actual prompt in Centurion before acting. Set CENTURION_DATABASE explicitly. The operator helper verifies the installed workflow identity, waiting root, current rollback request and pending approval before invoking the local Centurion CLI in process. The daemon socket does not serve interaction answers. A browser import never authorizes or triggers a mutation.

## State machines and activities

With a run selected, switch **Projection** between **UML · Sequence**, **UML · State machine** and **UML · Activity**. The scenario and run stay in the URL. Choosing a different scenario clears the run. A standalone authored state machine or activity has its own owner and remains independent of run matching.

The state machine for a scenario summarizes one recorded event stream. Select the parent or a particular child by group path and item. Repeated transitions share an arrow with a count. Select a recorded event to find its state, or use **Current state** to find the last observed phase. The ordered list retains individual event numbers. A child event number has meaning only within that run. These states summarize activity, join, retry, approval and terminal events. They do not establish the exact instant that a worker began executing or validate a separately authored state machine.

The activity view derives control flow from sequence messages. Horizontal bars delimit parallel branches. Decision guards come from the scenario. The selected route and iteration come from recorded command keys. Expand one iteration to inspect its action outcomes or open a child history. The rollback section reports successful undo operations separately from the original failure. Without a selected run, the activity view shows the authored alternatives and the state view shows a generic run lifecycle.

Try the [recovery workflow](examples/recovery/README.md) to inspect a retry and a fallback in different iterations, or the [resumable cleanup workflow](examples/resume/README.md) to follow a recorded decision through compensation.

## Compare an authored state machine

Open **Map → UML · State machine**, select the owner of the authored machine, then choose a mapped Centurion run or import an observation. Select a finding or recorded event to locate its source state. The selector summarizes each run's findings. If the same mapping includes a sequence, switching to Sequence or Activity preserves the run.

The graph check follows every declared edge from the initial state, including cycles and guarded alternatives. It never executes guard text. Amber states have no structural path from the initial state. Reachable states that this run skipped appear in a separate list. Observed deviations never change structural reachability.

For a standalone machine, keep the existing product, graph and workflow identity fields in the observation mapping and replace feature, scenario and bindings with a `stateMachine` object. A combined mapping can retain both sets of fields. Set `owner` to the architecture node ID and `events` to an array of rules. See the [worked example](examples/conformance/README.md).

- Each rule maps an exact Centurion `type`, optional command `key` and optional `outcome` to an authored `event`, destination step ID `to` and optional literal `guard`. Rules must not overlap. Map every significant outcome, including those the authored model may have omitted.
- Use success and failure for resolved child groups, and approve and reject for answered approvals. These events require outcome-specific rules. A negative completed check needs an explicit failure rule. Missing evidence cannot prove a match.
- Replay starts at the initial state and uses parent history order. Workflow start, running, status changes, activity scheduling and timer scheduling are context unless mapped. The comparison checks other events, including the terminal event. A finished run should end at a final state or one without outgoing edges.
- The current state's outgoing transitions must match the mapped event, target and guard exactly. An absent transition appears in dashed red. A missing handler for a failure is reported separately. Replay continues at a mapped target to avoid cascading findings. Events without a mapped target leave the cursor in place. Ambiguous matches require review.
- A workflow failure can follow a fully authored path. A successful run can deviate. The verdict includes the parent and explicitly mapped child streams. Sequence matching is independent.

### Child workflows and parallel branches

Add `groups` to `stateMachine` to check a fixed set of child slots. Each group has a unique command `key` and a `branches` array. Set `parallel: true` to require requested concurrency greater than one. This checks the requested policy. It cannot establish actual wall-clock overlap.

Each branch specifies the exact `item`, child `definitionId` from the Centurion store, machine `owner`, and its own `events`. Add nested `groups` to a branch to check another level. Re-export older observations to include child definition IDs. Omit groups on a stream to check only its own events.

Select a branch above the diagram to inspect its states, deviations and event history. Each stream follows its own sequence numbers. The comparison checks immediate ancestry, item identity, request size, join order and completed child count. An untaken conditional group needs no child history. A live request can still acquire children. Missing or incompatible evidence after a join is a finding.

### Transition coverage

Select a run and expand **Transition coverage**. The report combines finished roots in the discovery window and imported observations with the same product, revision, workflow name, version, source hash and state machine mapping. It counts each root ID once. Live families and families with child consistency findings are excluded. Child coverage includes only runs that executed the selected group and item path.

Each reachable declared transition counts once, including guarded alternatives. Edges from unreachable states and observed deviations are excluded. A loop can produce multiple traversals in one run. Select a row to locate the source state. Full coverage can coexist with unexpected transitions.

### Cancellation and interruption

A recorded cancellation request followed by a cancelled parent can end a group without a join. Explorer preserves completed siblings and reports any missing child evidence. For a fail-fast join, Explorer checks the trigger against the failed child and the skipped count against the cancelled siblings. A skipped count alone cannot identify a cancelled child. Inconsistent evidence excludes the family from coverage.

Use two rules on `workflow.cancel_requested` with outcomes `cancel` and `interrupt` to distinguish ordinary cancellation from supported fail-fast interruption. Map `workflow.cancelled` separately for the terminal transition. A single rule without an outcome still matches both request paths.

### Compare workflow revisions

Add a top-level `revisions` array of additional workflow pins to the discovery mapping. Each entry needs the same workflow name and its own exact version and source_sha256. Discovery exports each observation with its actual pin. A manually imported observation can also supply a baseline.

Choose a run and a branch, then select a baseline under **Coverage by revision**. The comparison requires the same product, graph, workflow name and state machine mapping, including child definition IDs. It compares parent workflow revisions against a fixed authored model. Each version and source hash has its own set of runs. A gained transition was exercised only in the selected revision, a lost one only in the baseline. Differences in sampled inputs can also change coverage. No comparison is made when either side lacks finished runs on that path. See the [interruption example](examples/interruption/README.md).

### Compare two authored models

Capture a previous revision with a single workflow pin. Use a matching graph response from `api/graph?diagrams=1` and its original store. Keep the archive outside the served folder until ready to share its graph and filtered histories with the viewer.

```sh
node discover-centurion.mjs old-mapping.json private-dir --snapshot old-graph.json
node discover-centurion.mjs mapping.json site --baseline private-dir/centurion-baseline.json --watch
```

Each cohort replays against its own authored graph. The owner ID, branch path and workflow name must match. The model panel compares reachable edges by source ID, event, literal guard and destination ID. Added and removed describe changes to that reachable set. Gained and lost describe exercise of shared edges. The separate workflow revision panel holds the model fixed.

The overview compares the archived and current architecture by node ID. It reports added, removed, renamed and reparented nodes, changed authored diagrams, and link changes including requirement terms. Select a surviving node to investigate. Evaluation freshness and health are separate from structural drift.

**Run conformance** on Overview groups compatible observations by owner, workflow revision and binding. It combines imported histories and the discovery window, counting each root once. The report separates current findings from terminal execution status. Expand Inspect runs to open the parent comparison, then select a branch for its evidence.
