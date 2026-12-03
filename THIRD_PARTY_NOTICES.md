# Third-party notices

## Bundled Markdown renderer

The Markdown renderer bundled in `Claude printing script/print-cloud-chat.js` is adapted from `src/lib/markdown.js` in
[mostafaebrahimi/artifact-exporter-for-claude](https://github.com/mostafaebrahimi/artifact-exporter-for-claude),
revision `9e7e0fc1aaced464a60f1e57a6e1f7dfdc0dbc65`.

Copyright (c) 2026 Mostafa Ebrahimi. MIT License.

The full notice is embedded in the standalone console script and reproduced below.

```text
MIT License

Copyright (c) 2026 Mostafa Ebrahimi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Design references

The reconstruction and rendering architecture draws on the public descriptions
and code review of [bensquire/claude-exporter](https://github.com/bensquire/claude-exporter)
and [mostafaebrahimi/artifact-exporter-for-claude](https://github.com/mostafaebrahimi/artifact-exporter-for-claude).
The reconstruction core and browser orchestration are included in the standalone script.

React, React DOM, Babel, Mermaid and supported optional visualization libraries
are fetched from pinned public distribution URLs only when rendering needs them;
their runtime source is not included in the console bundle. Each keeps its own
license.
