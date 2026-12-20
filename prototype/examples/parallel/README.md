# Parallel order verification

Use Centurion 0.2.2 with the Lua 5.5 v7 engine, Python 3, Bash and a Forma build supporting parallel scenarios. From the Explorer repository root, build the prototype and run the demo.

```sh
npm --prefix prototype run build
cd prototype
bash examples/parallel/run.sh
```

The script prints the temporary database path first. It checks both scripts and installs both bundles in a new store. Only the local principal is authorized. The process grant permits `/bin/sh` in the temporary worktree with a 5 second deadline and 4096 byte output limit. The worker checks the item name against two fixed values. The check uses only local directories and sleeps. Keep the temporary directory until verification finishes.

Set `DB` to the printed database path and run these commands in the same shell from `prototype/`. Use a fresh local page directory to avoid serving the store.

```sh
BASE=$(mktemp -d)
PAGES="$BASE/pages"
mkdir "$PAGES" "$BASE/project"
cp ../dist/prototype.* "$PAGES/"
cp -R examples/parallel/graph "$BASE/project/"
CENTURION_DATABASE="$DB" node discover-centurion.mjs examples/parallel/mapping.json "$PAGES" --watch &
WATCHER=$!
forma serve -port 48193 -page "$PAGES" "$BASE/project"
kill "$WATCHER"
```

Open [the authored sequence](http://127.0.0.1:48193/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=sequence) and choose the run.

- The parent requests two children with concurrency 2. Expect two overlapping scheduled intervals, two matched branches and a successful join.
- Catalog sleeps for 400 ms. Pricing makes a marker directory and sleeps for three seconds on its first attempt, exceeding the one second attempt timeout. Centurion retries automatically. Inspect pricing history for a retry and completion with different attempt IDs.
- Start another run using the same database in another terminal. The pricing marker already exists, so both checks should finish without retry. The new run appears without reloading the page. Selecting it clears the amber marker.

```sh
centurion --database "$DB" --daemon never run start verify-order@1 --wait --local --timeout 15
```
