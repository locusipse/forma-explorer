# Mixed order verification

## Spec and acceptance checks

Verify ordered calls around parallel work, including an ordered branch containing its own fork and join. The graph records the order independently of the Centurion bundles. Use the mapping to bind each authored step to a command key in its own run. The order of the binding array has no meaning.

| Check | Workflow | Evidence |
| --- | --- | --- |
| Prepare | The root prepares the order before requesting the verification group. | The prepare timer fires before the verify request. |
| Outer join | Catalog and pricing run concurrently. | The root schedules finalize only after verification resolves successfully. |
| Inner join | Pricing loads the quote, runs tax and discount concurrently, then publishes. | Load fires before the quote request. Publish starts after the quote group resolves successfully. |
| Failure | In fail mode tax fails after three seconds. Discount completes after six seconds. | Both groups collect results. Pricing and the root fail. Neither publish nor finalize is scheduled. |
| Cancellation | Cancel the active root while both groups are open. | The root and active children cancel. Completed steps retain their outcomes. Neither continuation runs. |

The bundles in `root/`, `branch/` and `leaf/` use Lua 5.5 v8 timers and owned child runs. They request no capability grants, paid services, credentials or attachments. This is a local execution fixture. Timer completion simulates a check. No external tax or catalog service is contacted.

## Reproduce

Use Centurion 0.2.2 with Lua 5.5 v8 support and the mixed-sequence Forma build. From `prototype/`, with dependencies installed, run the following in Bash. Keep the database outside the served directory.

```bash
npm run build
BASE=$(mktemp -d)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/mixed/install.sh "$CENTURION_DATABASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/mixed/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48196 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/mixed/mapping.json "$BASE/site" --watch &
watch_pid=$!
function demo_run { centurion --database "$CENTURION_DATABASE" --daemon join --json run "$@"; }
```

Open [the sequence view](http://127.0.0.1:48196/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence). Start one run at a time and select it in **Centurion run**. Expand a history and watch it update. A successful run takes about eleven seconds.

```bash
demo_run start mixed-root@1 --input '{"mode":"success"}'
demo_run start mixed-root@1 --input '{"mode":"fail"}'
```

For cancellation, capture a fresh run ID and cancel only that root.

```bash
id=$(demo_run start mixed-root@1 --input '{"mode":"success"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
sleep 4
demo_run cancel "$id" --reason "isolated demo"
demo_run history "$id"
```

Stop the local processes with `kill "$watch_pid" "$forma_pid" "$daemon_pid"` after verification.
