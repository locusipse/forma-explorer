# Compare a reservation machine with Centurion runs

This example adds a state machine to a separate copy of the [resume project](../resume/README.md). It uses the same Centurion bundles and store. The example deliberately omits the rejection transition and the failed manual retry transition. Escalated has no incoming path. These omissions demonstrate findings in the example specification.

From the prototype directory, use the resume example to prepare the isolated store and run its daemon. Keep CENTURION_DATABASE set to that store. Use a matching Forma binary and a fresh project directory.

```bash
npm run build
DEMO=$(mktemp -d)
python3 examples/conformance/prepare.py "$DEMO/project"
mkdir "$DEMO/site"
cp ../dist/prototype.* "$DEMO/site/"
forma lint "$DEMO/project/graph"
forma serve -port 48202 -page "$DEMO/site" "$DEMO/project" &
viewer_pid=$!
```

Once Forma is serving, pin the local graph revision and discover histories. Only the page assets and filtered observation index belong in the site directory.

```bash
curl -fsS 'http://127.0.0.1:48202/api/graph?diagrams=1' |
  python3 examples/conformance/bind.py "$DEMO/project"
node discover-centurion.mjs "$DEMO/project/mapping.json" "$DEMO/site" --watch &
watcher_pid=$!
```

Open [the verification state machine](http://127.0.0.1:48202/prototype.html#ref=PROD-01a294b6-0e73-733e-857d-341fe87d3801&view=Map&diagram=states&sheet=SYS-01a294b6-0e73-733e-857d-341fe87d3802). The authored machine and structural findings are available before selecting a run.

| Run | Expected comparison |
|---|---|
| Normal, partial, transient or approved manual recovery | The parent follows declared transitions, including modeled failures. |
| Manual recovery declined | An unexpected transition goes from Operator review to Releasing holds. |
| Stuck recovery approved | An unhandled failure goes from Retry authorized to Releasing holds. |

To resolve the example findings, add the declined and manual retry failed transitions from the respective states to cleanup. Connect Escalated only if the business process actually supports it. Regenerate the project and mapping for any changed model. Stop the comparison with `kill "$watcher_pid" "$viewer_pid"`.
