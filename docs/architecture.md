# Architecture

Forma serves static assets and its graph, query and note APIs together on loopback. The npm workspace builds the [default viewer](../prototype/app.js) with the vendored UI framework, D3, ELK and esbuild. [Backend access](../prototype/backend.js) handles graph refresh and per-node queries. [Links](../prototype/linked.js) to other projects are drawn from the graph answer. A linked graph is read from the same origin under `/api/projects/<ID>/`, one graph at a time. Optional [discovery](../prototype/discover-centurion.mjs) publishes a filtered same-origin index. The browser never opens a Centurion database.

The build writes the D3 viewer to both index.html and prototype.html. Serve only dist. A packaged Forma binary contains only these entry points and the JavaScript bundle. For live Centurion discovery, use an explicit page folder with a filtered run index.

The [fixtures](../testdata) mirror Forma server responses. For API changes, check them against the backend and run both suites as described in the [viewer guide](../README.md).

Graph refresh, evaluation reads and discovery share a two-second polling
loop. The viewer suspends it when hidden or after five seconds without user
input. Returning to the page resumes a single loop. A read already in flight
can finish. Disposing the viewer removes the activity listeners and timers.
