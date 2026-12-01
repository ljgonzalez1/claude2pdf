# Third-party notices

## Bundled Markdown renderer

`vendor/artifact-markdown.js` is adapted from `src/lib/markdown.js` in
[mostafaebrahimi/artifact-exporter-for-claude](https://github.com/mostafaebrahimi/artifact-exporter-for-claude),
revision `9e7e0fc1aaced464a60f1e57a6e1f7dfdc0dbc65`.

Copyright (c) 2026 Mostafa Ebrahimi. MIT License.

The full notice is preserved in `vendor/LICENSE-artifact-markdown` and embedded
in the standalone console bundle by `scripts/build.cjs`.

## Design references

The reconstruction and rendering architecture draws on the public descriptions
and code review of [bensquire/claude-exporter](https://github.com/bensquire/claude-exporter)
and [mostafaebrahimi/artifact-exporter-for-claude](https://github.com/mostafaebrahimi/artifact-exporter-for-claude).
The new core, browser orchestration and tests are maintained in this repository.

React, React DOM, Babel, Mermaid and supported optional visualization libraries
are fetched from pinned public distribution URLs only when rendering needs them;
their runtime source is not included in the console bundle. Each keeps its own
license. The test workflow installs real pinned packages to serve them locally
to isolated browser fixtures.
