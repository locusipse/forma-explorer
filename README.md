# Forma Explorer

Install the [unified release](https://github.com/locusipse/installer#install-and-update) and run `ctrn forma explorer`.


Forma Explorer opens on the product overview. Explore the architecture, trace a feature, inspect contracts and evaluation results, add a note, or drop text into the inbox and answer the change sets made from it. The [viewer guide](prototype/README.md) covers navigation and diagrams. The [Centurion guide](prototype/observed-sequences.md) explains how to compare recorded workflows with an authored model.

## Run locally

Use Node 22.12 or later and a Forma CLI with graph support. From the repository root run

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

## Verify

Run `npm run typecheck` for the projection and analysis modules, `npm test` for the viewer and `npm run build` for the distributable page. Forma's `make viewer-test` also compares the five fixtures in testdata against the server responses for Lending Desk and Game Engine. Review any API changes in both projects.
