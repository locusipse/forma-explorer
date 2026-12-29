# Forma Explorer

This repository is public. See [Contributing](CONTRIBUTING.md) and the [MIT license](LICENSE).

The [Forma API](https://github.com/locusipse/forma/blob/main/docs/guides/graph.md#serving-the-viewer) owns graph semantics and persistence.

## Context routing

| Work | Read first |
|---|---|
| Installing and running the viewer | [README](README.md) |
| Viewer behaviour | [Spec](docs/spec.md), [viewer guide](prototype/README.md) |
| Structure and decisions | [Architecture](docs/architecture.md), [decision records](docs/adr/README.md) |
| Recorded Centurion workflows | [Centurion guide](prototype/observed-sequences.md) |
| Branches, commits and pull requests | [Contributing](CONTRIBUTING.md), [Git rules](https://github.com/locusipse/project-standards/blob/main/general/git.md) |
| Writing and code standards | [Project standards](https://github.com/locusipse/project-standards) |

Before reporting done, run `npm ci`, `npm run typecheck`, `npm test`, `npm run build` and `git diff --check`. Check API changes against both example graphs and the fixtures in testdata. Serve only dist, since the checkout includes source and test data.
