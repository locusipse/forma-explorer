# Resume cleanup after a durable decision

## Spec and acceptance checks

Reserve an order and two resources. When commit fails, release pricing, catalog and order in reverse registration order. Register only successful work. A timeout may happen after the effect, so releasing an absent hold succeeds. Give each release at most two automatic attempts. Ask for approval only on exhaustion. Wait without holding a worker. Resume the same run at the blocked resource, then continue with the rest. Never repeat the earlier pricing release. Keep the original failure and list any outstanding holds.

| Mode | Acceptance evidence |
|---|---|
| normal | No rollback. All three reservation directories remain. |
| partial | Only catalog and order need release. |
| transient | Catalog times out once and succeeds on automatic retry. No approval. |
| manual, approve | Pricing stays released across a daemon restart. One approval permits one fresh catalog release, then order cleanup. No holds remain. |
| manual, reject | No manual catalog release. Order cleanup still runs. Catalog remains outstanding. |
| stuck, approve | The single approved retry fails. Order cleanup still runs. Catalog remains outstanding. |

Centurion 0.2.2 runs Lua 5.5 v8 under the local principal. The installer grants process execution only for the local check-line helper in the fresh scratch worktree. The helper uses empty directories as reservations and sleep to simulate timeouts. Each run needs a fresh token of letters, digits or hyphens. No credentials, external services, attachments or model budget are needed.

## Run locally

Use Bash from the Forma Explorer prototype directory with dependencies installed. Put centurion, centuriond and a Forma build supporting compensationPolicy on PATH.

```bash
npm run build
BASE=$(mktemp -d /private/tmp/forma-resume.XXXXXXXX)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/resume/install.sh "$BASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/resume/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48201 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/resume/mapping.json "$BASE/site" --watch &
watch_pid=$!
function reserve_order {
  centurion --database "$CENTURION_DATABASE" --daemon join --json run start resume-order@1 --input "$(printf '{"mode":"%s","token":"%s"}' "$1" "$(uuidgen)")"
}
reserve_order manual
```

Open [Resume interrupted cleanup](http://127.0.0.1:48201/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence). Select the new run. When it waits, inspect `ls "$BASE/checks"` and `centurion interaction list`. Only catalog and order should still be held. To test persistence, restart just the demo daemon.

```bash
kill -INT "$daemon_pid"
wait "$daemon_pid"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
centurion interaction list
```

Verify the same pending ID and prompt. Set RUN and REQUEST to the returned run and interaction IDs. Choose one action after inspecting the resource. To decline, use reject in place of approve.

```bash
node review-cleanup.mjs examples/resume/mapping.json "$RUN" "$REQUEST" approve
centurion run history "$RUN"
centurion run replay "$RUN"
ls "$BASE/checks"
```

Check the terminal history before replay. Successful cleanup still ends in workflow.failed because commit failed. Reuse the same installation with fresh runs for the other modes. Stop the demo with `kill "$watch_pid" "$forma_pid" "$daemon_pid"`.
