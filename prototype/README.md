# Forma Explorer guide

From the repository root, run `npm ci && npm run build`. Use `forma serve /path/to/project --page "$PWD/dist" --port 7457`. Open the [product overview](http://127.0.0.1:7457/). Existing prototype links still work. Vanilla graph-view v1 projects can use the standard Forma server. Authored UML diagrams require a Forma build that supports those definitions and the diagrams query.

Expand an architecture branch, trace a feature or open a record. Search by qualified name, full or short ID, kind, system or evaluation status.

The vendor archive in `vendor/` holds the UI library the viewer is built with. For a shared page, load the browser bundle without the standalone attribute and call `FormaViewer.mountApp(host, {baseURL: "/forma/"})`. Route that prefix to the Forma backend. The returned function unmounts the viewer.

## Navigation and refresh

Standalone links use stable product and node IDs. Explicit links take precedence over the last visit in this tab. Back and Forward restore the view, inspector tab, graph camera, panel visibility, expanded branches and scroll position. Embedded viewers keep independent histories in memory. Missing targets return to Overview with an explanation.

Overview requests the graph and product guide. Node details load on selection and are cached for the graph revision. The network layout runs on first use. While browsing, polls read the graph every two seconds and update evaluation summaries even when its structural hash is unchanged.

Run `npm test` from the repository root for the viewer suite. Build again before serving. For a live check, serve both example projects on separate ports. In Lending Desk search for `catalog.search.ranking`, open JSON, switch to Network and go Back. In Game Engine open the move-entity thread, zoom and reload.

## Architecture, threads and impact

Open **Architecture map** for the top-level systems and external dependencies. Select a card to inspect it. **Open architecture** descends one level, showing its children alongside the scope's incoming and outgoing dependencies. **Up one level** and the breadcrumb return to an enclosing scope. Use **Network** for the whole project.

Choose a feature in **Thread** to see the components Forma reports, grouped by level with their owning systems. Select a component for a clickable shortest path along recorded requirements. The **Impact** tab lists direct callers and the features returned by Forma's dependents query. Select a feature to open its thread with the original component highlighted. Back restores the Impact tab. A missing path is shown explicitly. Owning systems added for context do not imply a dependency.

For a live check on Lending Desk, open lending, select loans, open Impact and follow borrow-a-book. Select catalog.model to trace through loans and catalog.search. On Game Engine, switch among all four features and check that the lanes wrap on narrow screens.

## Contracts and evaluations

Select a component or feature and open **Contract** to inspect its intent, requirements and evaluation definitions. For example, open Lending Desk’s loans service to see the search provider’s inputs, outputs, promises and latency budget. **Checks** shows individual results, measurements and source locations. A stale failure describes the last recorded outcome. Select an affected descendant in **Details** or **Checks** to inspect its results directly.

Only an open Contract or Checks panel polls evaluation results. The data flow diagram separately loads contract definitions when opened. Links preserve the selected tab. The Markdown body of a record is available under **Document**.

## Architecture projections

Use **Map → Projection** to switch between scoped drill-down and product-wide diagrams. The URL stores the projection, selection and inspector tab. When a diagram groups the selected component under an ancestor, the highlight moves to that ancestor and the inspector stays on the component.

- **System context** shows systems and external dependencies. An arrow represents one or more requirements crossing that boundary.
- **Subsystems** adds top-level components. Select a boundary and open Details to see the nested requirements behind its arrows.
- **All components** includes nested components and their direct requirements, grouped by owning system.
- **Feature dependencies** starts with every feature. Each successive row group adds one hop along a requirement from the closest feature. A component appears once, even in a cycle. The graph records dependencies only. Runtime ordering is unknown.

- **C4 · Containers** draws a dashed boundary around each system. Services and command-line applications get their own cards. Libraries and data models stay with their closest runtime owner. A system card represents requirements attributed to the system itself or a system with no declared application. An external dependency stays outside. This [C4-style view](https://c4model.com/diagrams/container) cannot infer a database from a data model or identify a deployment host.
- **UML · Components** shows components grouped by system. Dashed open arrows run from the consumer to the provider. Open the links list to see which interface names the consumer uses. The diagram uses [UML](https://www.omg.org/spec/UML/2.5.1) notation for dependencies and retains Forma's component identities.
- **Data flow** follows declared contract data. Inputs travel from the consumer to the provider. Outputs travel back. An explicit read or write can establish direction without a type. A bare requirement alone contributes no flow. Open the flows list to inspect operations and payload types. Multiple terms in the same direction share one arrow.

Select a node to emphasize its incident links. For example, in Lending Desk open Data flow and select loans. The search request carries text to catalog.search and the response carries a list of books back to loans. In Game Engine, select engine to see the clock and input outputs.

All projections use the existing graph. Only Data flow also fetches evaluation definitions for consumers of requirements, with up to four concurrent requests. It caches contract definitions until the graph revision changes. A failed request offers Retry so an incomplete diagram cannot look authoritative.

## Authored sequences and UML

Open **Map → Projection → UML · Sequence** and choose a scenario. Filled arrows show synchronous calls, solid open arrows show signals, and dashed arrows show replies. Select a participant or a message recipient for the inspector. The URL keeps the scenario and selection. A deleted scenario returns to Overview with a notice.

For each sequence, the Activity projection shows the authored flow and the State machine projection shows a lifecycle. Choose a Centurion run to inspect observed transitions or activity outcomes. Switching between these three projections preserves the selected run. The projection menu also lists standalone state machines, activities, classes and deployments when Forma supplies them. Select a transition to focus its target. The viewer also provides shortcuts in the owning node's Details panel. The initial graph request asks for diagram data. Subsequent polls request the summary and reload diagram data on a revision change. Older servers can still provide the original projections.

Use the example generator `examples/diagrams/lending.py` in a Forma checkout and serve the generated project with the matching Forma binary. Open `/prototype.html` for the new views. See the [Centurion comparison guide](observed-sequences.md) for execution evidence.

To check an authored state machine, select its owner and a mapped Centurion run. The viewer distinguishes missing failure handlers and other unexpected transitions from structurally unreachable states. See the [comparison example](examples/conformance/README.md).

## Linked projects

A node of a Forma project may use an item that another project exposes. Its card then carries a dashed tag, and **Details** lists each link under **Outside this graph** with the project, the item and whether the link is pinned or follows the latest. A link that is broken, unresolved, changed or behind says so.

Use **Open** there, or the tag on the card, to see the other project's graph at the node that exposes the item. A tag opens the graph directly when its node has one link to a project on this machine. Otherwise it shows the details. A bar names the linked project and **Back to** returns to where you were. The browser's Back and Forward cross projects too. The address holds the project's ID, so a reload stays there.

A linked graph is read-only: notes are listed and cannot be added. Recorded Centurion runs belong to the served project and are not looked up for a linked one. Links are read with the graph, every two seconds while browsing. A graph served beside its code has no links.

## Authoring and diagnostics

Open Author queue to list open questions and proposals oldest first. Filter by system and select a record to open its relationships. The Notes tab reads notes for the selected node and saves only when you choose Add note. Document continues to show the node's authored prose. The Product features and Decisions and proposals projections show feature ownership and record context. If Forma rejects the graph, correct the listed issues and retry or wait for the next refresh.
