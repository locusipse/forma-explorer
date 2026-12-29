# Contributing to forma-explorer

Create a branch from the latest `main`. Keep each pull request focused on one change. Include the steps to reproduce a bug and a regression test when possible.

Use Node.js 22.22.2 or later (24.15 or later on Node 24). Run `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. Check viewer changes against an example graph served by Forma.

Run `git diff --check`, sign off your commits with `git commit -s` and describe the checks you ran in your pull request. Use synthetic examples and remove personal paths, run data and credentials from logs and screenshots.

For a suspected security issue, contact the maintainers privately before sharing details in a public issue.
