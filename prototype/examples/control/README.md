# Conditional order review

## Spec and acceptance checks

Compare the authored choice, bounded inspection loop and final confirmation with a real Centurion run. The order-control bundle in `root/` uses Lua 5.5 v8 durable timers to simulate operations. It requires only the local principal, no capability grants, no credentials or attachments and no paid services. The mode selects a deterministic scenario. The comparison uses command keys and events, and does not receive mode or result payloads.

| Mode | Expected path | Expected evidence |
| --- | --- | --- |
| standard | Standard approval | No line checks, then finalization |
| single | Review | One inspect/record exchange pair, then finalization |
| review | Review | Three complete iterations in order, then finalization |
| fail | Review | The first iteration completes. The workflow fails after the second inspection, before recording or finalizing. |
| cancel | Review | Cancel during the first inspection. The parent records cancellation and no finalization. |

## Reproduce

Use Centurion 0.2.2 with Lua 5.5 v8, a Forma build with choice and loop support, and a configured prototype checkout. From `prototype/` run these commands in Bash.

```bash
npm run build
BASE=$(mktemp -d)
export CENTURION_DATABASE="$BASE/run.db"
bash examples/control/install.sh "$CENTURION_DATABASE"
mkdir "$BASE/site" "$BASE/project"
cp ../dist/prototype.* "$BASE/site/"
cp -R examples/control/graph "$BASE/project/"
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
forma serve -port 48197 -page "$BASE/site" "$BASE/project" &
forma_pid=$!
node discover-centurion.mjs examples/control/mapping.json "$BASE/site" --watch &
watch_pid=$!
function demo_run { centurion --database "$CENTURION_DATABASE" --daemon join --json run "$@"; }
```

Open [Review order](http://127.0.0.1:48197/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence) and select the run from the Centurion menu. Expand an iteration to inspect event numbers. Replace review with standard, single or fail to exercise other paths.

```bash
demo_run start order-control@1 --input '{"mode":"review"}'
```

For the cancellation check, target the newly created demo run.

```bash
id=$(demo_run start order-control@1 --input '{"mode":"cancel"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
sleep 1.6
demo_run cancel "$id" --reason "isolated demo"
demo_run history "$id"
```

After verification stop these demo processes with `kill "$watch_pid" "$forma_pid" "$daemon_pid"`.
