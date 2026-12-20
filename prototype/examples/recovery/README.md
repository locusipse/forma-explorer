# Retry a line check and recover after exhaustion

## Spec and acceptance checks

The Centurion 0.2.2 root `recovery-order@1` reviews three lines. Lines one and three fan out to catalog and pricing in `recovery-check@1`. Line two takes the direct approval path. Record a line only after its selected route succeeds. Finalize after all three records. Both Lua 5.5 v8 workflows use the local principal.

Pricing and approval each allow two primary attempts with a one-second attempt timeout. The workflow uses `workflow.try_activity` and calls a separate backup once on exhaustion. The installer restricts process execution to the local `check-line` helper in a fresh directory. It sleeps to trigger real attempt timeouts and creates one marker per transient input. Always use a fresh token made of letters, digits or hyphens. No external services, model budget or credentials are required.

| Mode | Expected evidence |
|---|---|
| normal | All checks succeed on the first attempt. |
| recover | Pricing retries successfully on line one. Approval on line two and pricing on line three both recover through backups. Three records and finalization complete. |
| exhaust | The final pricing backup times out. Catalog succeeds. The last join fails and the root stops before recording line three or finalizing. |
| cancel | Cancel the root during the first pricing retry delay. The retry timer and activity cancel with no backup or record. |

## Run locally

From the prototype directory with dependencies installed, put the Centurion binaries and a Forma build supporting retry policies on PATH. Use Bash and a fresh scratch path.

```bash
npm run build
BASE=$(mktemp -d /private/tmp/forma-recovery.XXXXXXXX)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/recovery/install.sh "$BASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/recovery/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48199 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/recovery/mapping.json "$BASE/site" --watch &
watch_pid=$!
function recovery_run { centurion --database "$CENTURION_DATABASE" --daemon join --json run "$@"; }
function review_lines { recovery_run start recovery-order@1 --input "$(printf '{"mode":"%s","token":"%s"}' "$1" "$(uuidgen)")"; }
review_lines recover
```

Open [Review lines with recovery](http://127.0.0.1:48199/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence) and select the new run. Expand the last iteration and open pricing history. Try `review_lines normal` and `review_lines exhaust` for comparison. For `review_lines cancel`, copy the root ID and run `recovery_run cancel "$id" --reason demo` when pricing shows **Retry scheduled** during the eight-second delay.

Stop the demo with `kill "$watch_pid" "$forma_pid" "$daemon_pid"`. Keep the scratch directory if you need the histories.
