# Forma D3 prototype

From the Forma Explorer repository root, run `npm ci && npm run build`, then `npm --prefix prototype ci && npm --prefix prototype run build`. Rebuild the prototype after any build that clears dist.

With the Forma CLI installed, run `forma serve /path/to/project --page "$PWD/dist" --port 48184`. Open [the prototype](http://127.0.0.1:48184/prototype.html) or [the current viewer](http://127.0.0.1:48184/). The prototype opens on the product overview. Expand an architecture branch, trace a feature or open a record. Search by qualified name, full or short ID, kind, system or evaluation status.

The vendor archive pins [ui-framework](https://github.com/locusipse/ui-framework). For a shared page, load the browser bundle without the standalone attribute and call `FormaViewer.mountApp(host, {baseURL: "/forma/"})`. Route that prefix to the Forma backend. The returned function unmounts the viewer.

## Navigation and refresh

Standalone links use stable product and node IDs. Explicit links take precedence over the last visit in this tab. Back and Forward restore the view, inspector tab, graph camera, panel visibility, expanded branches and scroll position. Embedded viewers keep independent histories in memory. Missing targets return to Overview with an explanation.

Overview requests the graph and product guide. Node details load on selection and are cached for the graph revision. The network layout runs on first use. Polls read the graph every two seconds and update evaluation summaries even when its structural hash is unchanged.

Run `npm --prefix prototype test` from the repository root to rebuild the prototype and run its fixture tests. For a live check, serve both example projects on separate ports. In Lending Desk search for `catalog.search.ranking`, open JSON, switch to Network and go Back. In Game Engine open the move-entity thread, zoom and reload.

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

## What sequence diagrams need

A requirement expresses a dependency. Even a contract that takes and returns data leaves message order and repetition unspecified. For a first sequence view, add an ordered scenario to a feature. Give it a stable ID, a graph revision and a list of participants linked to Forma node IDs. Each message needs a unique ID, sender, receiver, operation and message kind. Link replies to calls. Validate references and show the source scenario alongside the diagram.

Start with one authored success path. Add guards, alternatives, loops and parallel groups when authors can supply them. For observed sequences, map trace spans to participants, preserve parent and correlation IDs, and use event order within each participant. Keep concurrent calls separate when their relative order is unknown. Clearly identify authored scenarios and observed runs.

Other UML views require their own evidence. Class diagrams need types, attributes and associations. State machines need initial states, events and guarded transitions. Deployment diagrams need a mapping of artifacts to execution environments. These facts cannot be recovered reliably from graph-view v1 alone.
