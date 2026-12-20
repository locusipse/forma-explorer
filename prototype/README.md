# Forma D3 prototype

From the Forma Explorer repository root, run `npm ci && npm run build`, then `npm --prefix prototype ci && npm --prefix prototype run build`. Rebuild the prototype after any build that clears dist.

With the Forma CLI installed, run `forma serve /path/to/project --page "$PWD/dist" --port 48184`. Open [the prototype](http://127.0.0.1:48184/prototype.html) or [the current viewer](http://127.0.0.1:48184/). The prototype opens on the product overview. Expand an architecture branch, trace a feature or open a record. Search by qualified name, full or short ID, kind, system or evaluation status.

The vendor archive pins [ui-framework](https://github.com/locusipse/ui-framework). For a shared page, load the browser bundle without the standalone attribute and call `FormaViewer.mountApp(host, {baseURL: "/forma/"})`. Route that prefix to the Forma backend. The returned function unmounts the viewer.

## Navigation and refresh

Standalone links use stable product and node IDs. Explicit links take precedence over the last visit in this tab. Back and Forward restore the view, inspector tab, graph camera, panel visibility, expanded branches and scroll position. Embedded viewers keep independent histories in memory. Missing targets return to Overview with an explanation.

Overview requests the graph and product guide. Node details load on selection and are cached for the graph revision. The network layout runs on first use. Polls read the graph every two seconds and update evaluation summaries even when its structural hash is unchanged.

Run `npm --prefix prototype test` from the repository root to rebuild the prototype and run its fixture tests. For a live check, serve both example projects on separate ports. In Lending Desk search for `catalog.search.ranking`, open JSON, switch to Network and go Back. In Game Engine open the move-entity thread, zoom and reload.
