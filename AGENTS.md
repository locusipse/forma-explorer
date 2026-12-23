# Forma Explorer

This repository is public. See [Contributing](CONTRIBUTING.md) and the [MIT license](LICENSE).

Read the [viewer guide](README.md), [spec](docs/spec.md) and [architecture](docs/architecture.md). The [Forma API](https://github.com/locusipse/forma/blob/main/docs/guides/graph.md#serving-the-viewer) owns graph semantics and persistence.

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build` and `git diff --check`. Check API changes against both example graphs and the five fixtures in testdata. Serve only dist, since the checkout includes source and test data.
