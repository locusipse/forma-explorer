# Architecture

Vite builds a static page with relative asset paths. The Go server in [Forma](https://github.com/locusipse/forma) serves the page and API together on loopback. The browser calls the server through [api.ts](../src/api.ts). [arch.ts](../src/arch.ts) projects answers into the visible graph. ELK calculates positions and React Flow renders the layout.

The [test fixtures](../testdata) are copies of Forma server responses. The frontend suite can run without a backend checkout. When the API changes, review and copy the updated contracts, then run the cross-repository comparison described in the [README](../README.md).
