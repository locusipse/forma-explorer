# Architecture

Forma serves static assets and its graph, query and note APIs together on loopback. The npm workspace builds the [default viewer](../prototype/app.js) with the vendored UI framework, D3, ELK and esbuild. [Backend access](../prototype/backend.js) handles graph refresh and per-node queries. Optional [discovery](../prototype/discover-centurion.mjs) publishes a filtered same-origin index. The browser never opens a Centurion database.

The build writes the D3 viewer to both index.html and prototype.html. Serve only dist. A packaged Forma binary contains only these entry points and the JavaScript bundle. For live Centurion discovery, use an explicit page folder with a filtered run index.

The [fixtures](../testdata) mirror Forma server responses. For API changes, check them against the backend and run both suites as described in the [viewer guide](../README.md).
