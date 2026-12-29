# Forma Explorer

Forma Explorer opens on the product overview. Explore the architecture, trace a feature, inspect contracts and evaluation results, or add a note. The [viewer guide](prototype/README.md) covers navigation and diagrams. The [Centurion guide](prototype/observed-sequences.md) explains how to compare recorded workflows with an authored model.

## Status

Version 0.2.0 of the viewer ships in Forma 0.3.0.

## Getting started

The viewer is part of the `forma` program, so there is nothing to install from
this repository.
[Forma 0.3.0](https://github.com/locusipse/forma/releases/tag/v0.3.0) holds
Forma Explorer 0.2.0, for macOS on arm64 and Linux on arm64 and x86-64
(`darwin-arm64`, `linux-arm64`, `linux-x86_64`). On a Mac, run

```sh
curl -fsSLO https://github.com/locusipse/forma/releases/download/v0.3.0/forma-0.3.0-darwin-arm64.tar.gz
mkdir -p "$HOME/forma-0.3.0"
tar -xzf forma-0.3.0-darwin-arm64.tar.gz -C "$HOME/forma-0.3.0"
"$HOME/forma-0.3.0/bin/forma" explorer /path/to/project
```

## Run locally

To work on the viewer, use Node.js 22.22.2 or later (24.15 or later on Node 24) and a Forma CLI with graph support. From the repository root run

```sh
npm ci
npm run build
forma serve /path/to/project --page "$PWD/dist"
```

Forma Explorer pauses automatic reads when the tab is hidden or after five
seconds without input. Returning to the tab or interacting with it resumes
updates. By default, `forma serve` exits after five minutes without a request,
starting at launch or when the last response finishes. Run the same command
again to reopen a saved link. Use `--idle-exit 0` for continuous serving.

Open [Forma Explorer](http://127.0.0.1:7457/). Both the root and existing links to `/prototype.html` load the same viewer. Serve only dist. With a sibling Forma checkout, `make -C ../forma build-explorer EXPLORER_DIR="$PWD"` packages the page into the CLI. Run `../forma/bin/forma serve /path/to/project` to use the embedded page.

## Licences

`npm run build` also writes `dist/THIRD-PARTY-NOTICES.txt`, the licences of the
third-party code and fonts in the page. It goes with the page wherever the page
is distributed. The build stops for a package with no licence file. What a
package holds and does not name, such as the Java compiled into elkjs, is in
[prototype/notices/](prototype/notices) under the package's version, so a new
version stops the build until its text is checked.

## Verify

Run `npm run typecheck` for the projection and analysis modules, `npm test` for the viewer and `npm run build` for the distributable page. Forma's `make viewer-test` also compares the graph and query fixtures in testdata against the server responses for Lending Desk, Game Engine and two linked test projects. Review any API changes in both projects.

## Documentation

| Document | What it covers |
|---|---|
| [Viewer guide](prototype/README.md) | Navigation, projections and diagrams |
| [Centurion guide](prototype/observed-sequences.md) | Comparing recorded workflows with an authored model |
| [Viewer behavior](docs/spec.md) | What the viewer does |
| [Architecture](docs/architecture.md) | How the viewer is put together |
| [Decision records](docs/adr/README.md) | Why it is built this way |

## License

Forma Explorer is under the [MIT license](LICENSE).
