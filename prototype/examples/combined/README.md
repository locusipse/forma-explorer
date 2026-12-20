# Choose a route on each line and join parallel checks

## Spec and acceptance checks

The authored loop processes zero to three order lines. Each iteration chooses direct approval or concurrent catalog and pricing checks. A verified line requires both children to succeed. Record the line only after the selected path completes. Finalize once all lines are recorded.

The `line-review` root and `line-check` worker run on Centurion 0.2.2 with Lua 5.5 v8. Durable timers simulate business operations. These bundles use the local principal, no capability grants, no external services, no attachments and no model budget. Only this isolated demonstration uses the mode input. Explorer reads event metadata and command paths.

| Mode | Expected run evidence |
|---|---|
| empty | No iterations or children. Only finalization runs. |
| direct | Approve and record once, then finalize. No children. |
| mixed | Lines one and three each request two children with concurrency two. Line two takes direct approval. Both joins precede their respective records and all records precede finalization. |
| fail | Pricing fails only on line three. Catalog completes. The first two lines stay recorded. Line three and finalization have no record or finalize command. |
| cancel | Cancel the root during the third line. Completed work remains visible. Active children cancel and finalization never starts. |

## Run locally

From the prototype directory, with dependencies installed and a Forma build supporting authored loops, choices and parallel groups, use Bash to create a fresh project and database.

```bash
npm run build
BASE=$(mktemp -d)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/combined/install.sh "$CENTURION_DATABASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/combined/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48198 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/combined/mapping.json "$BASE/site" --watch &
watch_pid=$!
function demo_run { centurion --database "$CENTURION_DATABASE" --daemon join --json run "$@"; }
```

Open [Review order lines](http://127.0.0.1:48198/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence). Start a run and choose it in the Centurion menu. Expand an iteration and select **View history** under pricing. The run label includes the line number and case. Replace mixed with empty, direct or fail for the other paths.

```bash
demo_run start line-review@1 --input '{"mode":"mixed"}'
```

For cancellation, wait for the third line's child request in the new run. Stop polling after 30 seconds. Only cancel the root if that request appears.

```bash
id=$(demo_run start line-review@1 --input '{"mode":"cancel"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
for attempt in {1..30}; do
  if demo_run history "$id" | grep -F 'lines/3/route/verify/checks' | grep -q 'children.requested'; then
    demo_run cancel "$id" --reason "isolated demo"
    break
  fi
  sleep 1
done
demo_run history "$id"
```

Stop the local demo processes after verification with `kill "$watch_pid" "$forma_pid" "$daemon_pid"`.
