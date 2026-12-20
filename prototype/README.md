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

Only the open Contract or Checks panel requests evaluation data during live refresh. Links preserve the selected tab. The Markdown body of a record is available under **Document**.
