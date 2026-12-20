# Verify cancellation across two workflow revisions

## Specification and acceptance checks

Use Centurion 0.2.2 with Lua 5.5 v8 and the local principal. Run bounded catalog and pricing checks concurrently. Both must pass to complete. The two root revisions differ only in group failure policy. The child uses timers, needs no grants or attachments and has no model cost.

| Case | Revision 1, collect all | Revision 2, fail fast |
|---|---|---|
| Normal | Both children complete | Both children complete |
| Catalog declines | Pricing completes, parent fails | Pricing is interrupted, parent fails |
| Cancel after catalog completes | Catalog stays complete, pricing and parent cancel | Same |

The exercise checks terminal root status and replays all 18 histories. In Explorer choose **verification** and the failed v2 run. Select **checks / pricing**. Expect an interruption after catalog failed, with one gained interrupt transition. Pricing covers 4/6 reachable edges in v1 and 5/6 in v2. In the cancelled run expect pricing to cancel with its parent. Parent coverage is 7/7 in both revisions.

## Run from the prototype directory

Use a fresh directory and a Forma build with state machines. The exercise requires an empty store and cancels only the two roots it starts for cancellation checks.

```bash
set -e
npm run build
D=$(mktemp -d)
export CENTURION_DATABASE="$D/demo.db"
python3 examples/interruption/bundles.py "$D"
centurion --daemon never db migrate
for folder in child first second; do
  centurion script check "$D/$folder/main.lua" --engine-version lua-5.5-v8 --input '{"mode":"normal","name":"catalog"}'
  centurion --daemon never bundle install "$D/$folder"
done
centuriond serve --database "$CENTURION_DATABASE" &
daemon_pid=$!
sleep 1
python3 examples/interruption/exercise.py "$D"
mkdir "$D/site"
cp ../dist/prototype.* "$D/site/"
forma lint "$D/project/graph"
forma serve -port 48204 -page "$D/site" "$D/project" &
viewer_pid=$!
sleep 1
curl -fsS 'http://127.0.0.1:48204/api/graph?diagrams=1' |
  python3 -c 'import json,sys,pathlib; p=pathlib.Path(sys.argv[1]); m=json.loads(p.read_text()); m["graph"]=json.load(sys.stdin)["hash"]; p.write_text(json.dumps(m))' "$D/project/mapping.json"
node discover-centurion.mjs "$D/project/mapping.json" "$D/site"
```

Open [the state machine](http://127.0.0.1:48204/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=states&sheet=SYS-01a294b6-0e73-733e-857d-341fe87d3802). Stop the example with `kill "$viewer_pid" "$daemon_pid"`.
