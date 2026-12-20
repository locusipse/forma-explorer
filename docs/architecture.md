# Architecture

Forma serves static assets and its graph, query and note APIs together on loopback. The npm workspace builds the [default viewer](../prototype/app.js) with the vendored UI framework, D3, ELK and esbuild. [Backend access](../prototype/backend.js) handles graph refresh and per-node queries. Optional [discovery](../prototype/discover-centurion.mjs) publishes a filtered same-origin index. The browser never opens a Centurion database.

Vite builds [Classic](../src/ArchApp.tsx) with React Flow and ELK. Its API adapter lives in [api.ts](../src/api.ts). The [publish step](../publish.mjs) moves that entry point to classic.html and installs the D3 page at the root. Serve only dist. Keep observation archives and source trees outside dist and rebuild the index after a clean build.

The [fixtures](../testdata) mirror Forma server responses. For API changes, check them against the backend and run both suites as described in the [viewer guide](../README.md).
