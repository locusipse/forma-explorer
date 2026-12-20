# Roll back a partially reserved order

## Spec and acceptance checks

Reserve an order, then reserve catalog and pricing resources concurrently. Wait for both branches. Commit only when both succeed. After failure, release successful reservations once each in reverse registration order. Continue after a release failure and preserve the original workflow failure.

The parent `rollback-order@1` registers the order first. It reads the settled `rollback-check@1` children in catalog, pricing order, independent of scheduler timing. Each successful child registers its own undo. The parent executes cleanup serially and reports any outstanding releases.

| Mode | Evidence in root history | Reservations left |
|---|---|---|
| normal | Commit completes without rollback | order, catalog, pricing |
| partial | Pricing times out. One child succeeds. Release catalog then order. No commit. | none |
| late | Commit times out. Release pricing, catalog, order. | none |
| stuck | Commit times out. Pricing release times out. Catalog and order still release. | pricing |

Centurion 0.2.2 runs Lua 5.5 v8 under the local principal. The installer grants each bundle process execution only for the scratch directory's `check-line` helper. It models a reservation with an empty directory, releases it with rmdir and simulates a timeout with sleep. No credentials, external services, attachments or model budget are needed. Use a new token of letters, digits or hyphens per run. This is a local demonstration and provides no transactional guarantees for external systems.

## Run locally

From Forma Explorer's prototype directory with dependencies installed, use Bash and put Centurion, centuriond and the Forma build supporting compensation on PATH.

```bash
npm run build
BASE=$(mktemp -d /private/tmp/forma-rollback.XXXXXXXX)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/rollback/install.sh "$BASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/rollback/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48200 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/rollback/mapping.json "$BASE/site" --watch &
watch_pid=$!
function reservation_run {
  centurion --database "$CENTURION_DATABASE" --daemon join --json run "$@"
}
function reserve_order {
  reservation_run start rollback-order@1 --input "$(printf '{"mode":"%s","token":"%s"}' "$1" "$(uuidgen)")"
}
reserve_order partial
```

Open [Reserve and commit an order](http://127.0.0.1:48200/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence). Select the run and compare the root event numbers with `reservation_run history "$id"` using the returned ID. Inspect `ls "$BASE/checks"` for directories named `held-<token>-<resource>`. Repeat with normal, late and stuck. Stop the demo with `kill "$watch_pid" "$forma_pid" "$daemon_pid"` when finished.
