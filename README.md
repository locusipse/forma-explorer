# Forma Explorer

The default page is the [D3 viewer](prototype/README.md). Start with Overview, open an architecture projection or a feature thread, and select a node for details, contracts, checks and notes. [Compare Centurion runs](prototype/observed-sequences.md) with authored diagrams when matching evidence is available. A normal build serves the redesign at `/` and `/prototype.html`. The previous viewer remains accessible at `/classic.html`.

## Classic viewer

A local page that draws the architecture graph. It is served by `forma
serve`, and shows the graph as three screens, each of one level of the
graph: the drill-in (rectangles and arrows, laid out in layers; selecting a
node with children redraws the view as that node's graph, with a breadcrumb
back and its neighbours as stubs on the rim), the network (circles and
lines, coloured by system) and the thread (the levels as lanes, with only
what one feature's thread touches). A node is coloured by the roll-up of its
own evals. A node with nodes nested in it (a system's components, a
component's nested components) also shows what is inside it, from the
`inside` field the program computes: a red ring and a badge, "N failing
inside", when a descendant fails, and an amber badge, "stale inside", when
none fails and one is stale, with the names in a tooltip and, in the panel,
links to them. A stale result that was a fail is not hidden when the graph
changes: the node keeps its amber fill and wears a small red corner badge,
"failed before" (tooltip: "N results failed on an older graph"), from the
`stale_fail` count of its evals; a node with such a descendant
(`inside.stale_failing`) shows "stale fail inside", red on amber, instead of
"stale inside" but never instead of "N failing inside"; in the panel an eval
that is stale and was fail shows `stale` with a red `was fail` tag, and the
Inside lines list the names. A legend below the drawing says what the colours and marks are, so it covers no
node. The top level is the product's: the breadcrumb starts at its name, and
with nothing selected the panel shows the product's name, intent and background
(the prose file its manifest lists, from the `node` query), and the count of
nodes includes it.
Selecting a node opens a panel with what the program answers about it: its
fields (with "where" naming its folder in the graph), evals, the records about it, the features that depend on it and its
notes, with a box to add one. The panel never describes a node the screen does
not show: a quick view or a level change that leaves the selection out clears
it, and a node opened from the panel or the queue is first brought into view,
on the level that draws it. Selecting a feature lights every component its
thread runs through, and selecting a component lights the features that
depend on it. Four quick views filter the level: `all`, the default, shows
every node of it; `product` shows the product features and the systems they
touch; `architecture` shows components only; `decisions` shows the records
and what each is about, drawn as faded context. A queue panel lists what
waits on the author, oldest first and by system. A graph with lint errors
shows its problem list instead, with a button to ask again, and so does a
409 from any other call; a failure of the server on `api/graph` shows its
message. The thread's lanes are the levels the program gives each node: the
feature, the nodes outside the system (level 1), the systems (2) and the
components (3). A lane wider than the canvas goes on in rows below it, so that
the thread opens with every node on screen at a zoom where names are readable.
Where two nodes are joined by several edges, one label lists every term; labels
are placed so that none covers another or a node. Every screen opens fitted to
the canvas.

Anywhere else, with no program to ask, it shows a short message that says so.

In Classic, the product view's "systems a feature touches" and the
record relations of the panel (the records about a node, what a record is
about, supersedes and cites) are still computed in the page from the
graph-view edges. They move into a program query later. It is TypeScript on
React Flow, laid out with ELK, and reads two documents, the only contracts
with the program: `"forma": "graph-view"`, `"version": 1` from `GET
/api/graph`, and the answers of `/api/query/<name>` and `/api/notes`. The
page is separate from the `forma` binary and needs Node only to build it.

## Use

From the root of this repository, with Node 22.12 or later and the Forma CLI installed, run

```sh
npm ci
npm run build
forma serve /path/to/project --page "$PWD/dist"
```

Open [the local viewer](http://127.0.0.1:7457/). The page uses the same origin for the graph, queries and notes.

With a sibling [Forma checkout](https://github.com/locusipse/forma), you can also run
`make -C ../forma serve DIR=examples/graph/lending-desk EXPLORER_DIR="$PWD"`.
The Go CLI and API remain in Forma.

## Test

The root npm workspace builds and tests both viewers. Run `npm run typecheck`, `npm test` and `npm run build` after installing dependencies.
For API changes, copy the four reviewed JSON fixtures from Forma's
`internal/cli/testdata/serve/` to `testdata/`. Forma's `make viewer-test` compares
the copies before testing this checkout.

`testdata/lending-desk.graph-view.json` is what `forma serve` answers to
`GET /api/graph` for the lending desk example, kept current by
`TestServeGraphFixture`, and `testdata/lending-desk.queries.json` holds the
answers of the queries the page asks, by request path, kept current by
`TestServeQueryFixture`. `testdata/game-engine.graph-view.json` and
`testdata/game-engine.queries.json` are the same for the game engine example
(the product and each feature's thread, `TestServeGameEngineFixtures`). The architecture screens' tests (`src/arch.test.ts`,
and `src/ArchApp.test.tsx` for the page as it opens) read them: the pure functions in `src/arch.ts` turn them into the nodes and
edges each screen draws, and `src/api.ts` is the classic page's only way to the
server. The routes are in the
[graph guide](https://github.com/locusipse/forma/blob/main/docs/guides/graph.md#serving-the-viewer).

## Classic viewer limitations

The design's later stages: the proposed-diff view (a change opened in the
thread screen, before and after; the server has no diff to answer with yet),
a timeline over change records (there are none yet), notes on a node that
become corrections, collapsing a region into one node, and editing a node in
the page.
