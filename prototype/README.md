# Forma D3 prototype

From the Forma Explorer repository root, run `npm ci && npm run build`, then `npm --prefix prototype ci && npm --prefix prototype run build`. Rebuild the prototype after any build that clears dist.

With the Forma CLI installed, run `forma serve /path/to/project --page "$PWD/dist" --port 48184`. Open [the prototype](http://127.0.0.1:48184/prototype.html) or [the current viewer](http://127.0.0.1:48184/). The prototype polls the graph hash and fetches node summaries when the graph changes.

The vendor archive pins [ui-framework](https://github.com/locusipse/ui-framework). For a shared page, load the browser bundle without the standalone attribute and call `FormaViewer.mountApp(host, {baseURL: "/forma/"})`. Route that prefix to the Forma backend. The returned function unmounts the viewer.
