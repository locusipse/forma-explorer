# Live order verification

## Spec and acceptance checks

Observe a running Centurion workflow, follow two levels of fan-out, preserve sibling outcomes when a branch fails and verify cancellation through the tree. Use the graph in this directory. The pricing service declares tax and discount dependencies. Its enclosing call owns a fanOut with two call and reply pairs. The mapping binds these calls to the quote group by ID.

| Check | Workflow | Evidence |
| --- | --- | --- |
| Live | The root starts catalog and pricing concurrently. | The root waits for children. Catalog completes after a four-second durable timer while pricing remains open. |
| Nested | Pricing starts tax and discount concurrently. | Both children appear under pricing. In success mode all four children complete and both joins succeed. |
| Failure | In fail mode tax fails after seven seconds. Both groups collect all outcomes. | Discount completes after twelve seconds. Catalog stays completed. Pricing and root fail. |
| Cancellation | Cancel the active root before four seconds. | Each of the five histories records the cancellation request and terminal cancellation. A child already completed before cancellation keeps its result. |

The bundles in `root/`, `branch/` and `leaf/` use Lua 5.5 v8 timers and owned child runs. They request no capability grants, paid services, credentials or attachments. This is a local execution fixture. Timer completion simulates a check. No external tax or catalog service is contacted.

## Reproduce

Use Centurion 0.2.2 with Lua 5.5 v8 support and the parallel-scenario Forma build. From `prototype/`, with dependencies installed, run the following in Bash. Keep the database outside the served directory.

```bash
npm run build
BASE=$(mktemp -d)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/live/install.sh "$CENTURION_DATABASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/live/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48195 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/live/mapping.json "$BASE/site" --watch &
watch_pid=$!
function demo_run { centurion --database "$CENTURION_DATABASE" --daemon join --json run "$@"; }
```

Open [the sequence view](http://127.0.0.1:48195/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence). Start one run at a time and select it in **Centurion run**. Expand a history and watch it update. Each run takes about twelve seconds.

```bash
demo_run start order-root@1 --input '{"mode":"success"}'
demo_run start order-root@1 --input '{"mode":"fail"}'
```

For cancellation, capture a fresh run ID and cancel only that root.

```bash
id=$(demo_run start order-root@1 --input '{"mode":"success"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
sleep 2
demo_run cancel "$id" --reason "isolated demo"
demo_run history "$id"
```

Stop the local processes with `kill "$watch_pid" "$forma_pid" "$daemon_pid"` after verification.
