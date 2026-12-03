# Print a Claude chat — v10

**Console script:** [`print-cloud-chat.js`](./print-cloud-chat.js). Paste the entire file into the developer console of the Claude conversation. Edit the configuration at the bottom before pasting. A separate preview opens, and the print dialog appears automatically when the selected export is complete.

Choose **Save as PDF**, disable the browser's **Headers and footers**, and enable **Background graphics**. A4 with 5 mm margins remains the default. No screen-sharing, recording, or display-capture permission is requested.

## Conversations and artifacts

The default `dataSource: "auto"` reads Claude's conversation endpoint with your existing browser session and combines it with the original rich DOM capture. This recovers offscreen messages and artifact sources without clicking every artifact card. Public `/share/` pages use the snapshot endpoint. Organization discovery supports personal and other accessible organizations; requests have one total timeout budget.

Artifact commands are replayed in active-branch order. Creation and full rewrites establish complete sources; edits replace their exact original text. Missing or ambiguous edits are retained in the source archive and reported as partial. Earlier versions remain immutable. Legacy `<antArtifact>` blocks are supported.

SVG diagrams from Claude's `visualize` tool are also recovered from their tool inputs or matching MCP results. This includes visualizations embedded in opaque `claudemcpcontent.com/mcp_apps` frames, whose DOM cannot be read by the chat page. The exporter associates recovered visualization sources with those frames and prints their vector content in the appendix. A frame with no recoverable source remains explicitly incomplete.

Interactive `visualize.show_widget` / `mcp__visualize__show_widget` calls are supported too, including HTML fragments, scripts and canvas graphics without an SVG. By default, `preserveWidgetState: true` keeps recognized mounted widgets in their current state: switches, score, health, sliders and the visible animation frame. The verified API supplies the transcript, so history scrolling does not unmount and restart these widgets.

For a mounted widget, use the preview's **Print / Save as PDF** button (or automatic printing). The dialog opens from the original conversation, where the original iframe is temporarily moved into the print layout with `Element.moveBefore`, preserving its browsing context. The frame is scaled to fit the printable page; the rest of the conversation remains in normal multipage flow. Closing or cancelling the dialog restores the widget and preview. If the browser does not deliver `afterprint`, click **Restore conversation** in the original tab or run `restoreClaudePDF()` there. Keep both tabs open until printing finishes. Ctrl+P in the preview alone cannot include the original cross-origin widget.

State preservation requires browser support for `Element.moveBefore` and an unambiguous match between a mounted widget and its recovered API source. An unsupported browser gets an explicit incomplete result. With no mounted matching widget, or with `preserveWidgetState: false`, HTML is rendered from its source and starts from its initial state; its report says `snapshotState: "source-initial-state"`. A preserved widget reports `snapshotState: "current-widget"` and `printTarget: "conversation"`. The source ZIP retains the original code, rather than serializing the widget's live memory.

Standalone SVGs receive printable fallback colors for `--t` and typography for the `ts` and `th` classes, which the visualization host normally supplies. Explicit source colors and font rules take precedence. SVG geometry, labels, `viewBox`, definitions and marker references are retained; the source archive keeps the original SVG.

The PDF includes an artifacts appendix. `artifactVersions: "latest"` includes each artifact's final reconstructed version; `"all"` includes its history. The preview's **Download artifact sources (.zip)** button saves the selected original sources and a JSON manifest with versions and completeness diagnostics. ZIP creation is local and requires no service or dependency.

| Artifact | Printed output |
|---|---|
| Markdown | Headings, nested lists, tables, quotes and code, using the bundled Markdown renderer |
| Code | Selectable, wrapped source |
| HTML | Static snapshot after isolated execution, resource loading and DOM quiet |
| SVG | Vector DOM, with readable canvas content converted to images where needed |
| React/TSX | Babel compilation and React rendering in an isolated frame; a default component or `App` is required |
| Mermaid | Diagram rendered to SVG in an isolated frame |

Set `artifactMode: "source"` to print original source without executing or loading rendering libraries. `"both"` prints the view and its source. An unsuccessful visual render always keeps the available source and reports the failure.

Recovered HTML and React sources run in sandboxed frames with opaque origins, without parent DOM, cookie, or extension API access. Only sanitized, static snapshots of those renderers are inserted into the printable document. Snapshot contents flow across pages rather than staying inside a short scrolling iframe. The mounted-widget path prints the existing iframe through the browser instead, retaining its original sandbox and origin. Readable existing frames preserve their current DOM and form/canvas state. DOM-only mode also collects recognized visible artifact panels.

## Completeness and failures

The result includes `messagesComplete`, `expansionsComplete`, `artifactsComplete`, `resourcesComplete`, `inventoryVerified`, `artifactCoverage`, per-artifact diagnostics and a serializable `report`. `complete` requires all selected content categories to pass. A missing or failed image, inaccessible artifact, failed patch, preview cap, render timeout or unverified artifact inventory pauses automatic printing when `allowPartial: false`.

Diagnostics remain visible in the PDF. The preview always offers an explicit print button, including **Print partial export** when needed. `allowPartial: true` permits automatic printing of partial output.

If the internal API changes or is unavailable, `auto` retains DOM capture and explains what could not be verified. `dataSource: "dom"` deliberately limits coverage to scanned messages and discoverable visible artifacts; its report says `artifactCoverage: "visible-dom"`. It cannot certify artifacts that were never opened. `dataSource: "api"` reconstructs the chat without depending on transcript selectors.

To cancel any active stage, including API recovery and artifact rendering, run `cancelClaudePDF()` in the original tab. Keep that tab open while the export runs.

## Options

All options are validated. Unknown names and invalid values produce an error before a preview opens. Run `printClaudePDF.help()` for the full option descriptions or `printClaudePDF.validate({...})` to validate without exporting.

```javascript
printClaudePDF({
  page: "A4",
  margin: "5mm",
  theme: "light",
  dataSource: "auto",
  captureArtifacts: true,
  artifactVersions: "latest",
  artifactMode: "rendered",
  allowPartial: false,
  printAutomatically: true
});
```

| Option | Default | Values / effect |
|---|---|---|
| `page` | `"A4"` | `"A3"`, `"A4"`, `"A5"`, `"Letter"`, `"Legal"` |
| `margin` | `"5mm"` | `"0"` or 1–4 nonnegative CSS lengths |
| `landscape` | `false` | Horizontal paper |
| `theme` | `"light"` | `"light"`, `"dark"`, `"current"` |
| `title` | `true` | Add the conversation title |
| `showMessageRoles` | `true` | Show You / Claude labels |
| `copySiteStyles` | `true` | Reuse Claude's conversation styling |
| `dataSource` | `"auto"` | `"auto"`, `"dom"`, `"api"` |
| `apiTimeout` | `10000` | Total API recovery budget, 1–60000 ms |
| `scan` | `true` | Collect virtualized messages by scrolling |
| `scrollDelay` | `250` | Delay between scrolls, 0–10000 ms |
| `retries` | `3` | Additional history passes, 0–6 |
| `maxScrollSteps` | `18000` | Steps per pass, 1–100000 |
| `expand` | `true` | Expand recognized nested disclosures and tool/thinking steps |
| `expandDelay` | `80` | Minimum delay after each click, 0–10000 ms |
| `expandWait` | `100` | Required DOM quiet, 0–60000 ms |
| `expandRetries` | `3` | Additional failed-click attempts, 0–10 |
| `maxExpansionClicks` | `18000` | Click budget, 0–100000 |
| `captureArtifacts` | `true` | Include artifacts and accessible embedded state |
| `preserveWidgetState` | `true` | Print recognized mounted interactive widgets in their current state from the original conversation |
| `artifactWait` | `15000` | Maximum time per visual artifact, 0–60000 ms |
| `artifactSettle` | `300` | Required artifact DOM quiet, 0–10000 ms |
| `artifactVersions` | `"latest"` | `"latest"` or `"all"` |
| `artifactMode` | `"rendered"` | `"rendered"`, `"source"`, `"both"` |
| `artifactScripts` | `true` | Permit artifact scripts only in the isolated renderer |
| `artifactLibraries` | `true` | Load pinned rendering libraries when required |
| `maxArtifactPreviews` | `400` | Visual preview budget, 0–5000; sources remain available |
| `allowPartial` | `false` | Permit automatic printing with incomplete content |
| `printAutomatically` | `true` | Open the print dialog after preparation |
| `imageWait` | `14000` | Image loading budget, 0–120000 ms |
| `debug` | `false` | Extra console diagnostics |
| `light` | — | Deprecated Boolean alias for `theme` |

Recognized controls are expanded one at a time and re-queried after every render. The scanner preserves delayed/remounted messages, handles repeated control labels, and reports stuck controls or budgets. Previously supported expansion behavior and cancellation remain available.

## Rendering dependencies and limits

The console file includes its own reconstruction and Markdown code. React and Mermaid rendering optionally fetch pinned runtimes from public CDNs: React/React DOM 18.3.1, Babel 7.26.9, Mermaid 11.4.1; React artifacts can also use lucide-react 0.468.0, Recharts 2.15.0, D3 7.9.0 and Lodash 4.17.21. Tailwind 3.4.17 is loaded for React artifacts that use `className`. HTML artifacts can load the resources their own source requests. The exporter does not upload chat content to a conversion service. Artifact code can itself make network requests from its isolated renderer.

Custom imports such as `@/components/ui/*`, unavailable backends, authenticated external assets and unsupported runtime APIs may prevent a render. The source is retained with an explicit failure. Disable `artifactLibraries` to prevent the exporter from loading its optional runtimes, or use source mode for an export that executes no artifact code. `artifactScripts: false` strips source scripts; a document that depended on them is reported as potentially incomplete.

A printed PDF represents one static application state, including the visible diagram and animation frame. It cannot play animations or offer interactive controls; hidden tabs, offscreen content inside a widget and other possible interactions are not captured by the mounted-widget path. Keep the source ZIP for reuse. Recovered sources cannot restore versions or data no longer provided by Claude. Snapshots may differ in custom fonts, pseudo-elements, shadow DOM or nested embeds; detected unavailable content is reported. Markdown rendering is intentionally limited and does not independently typeset TeX. Existing rendered math can survive rich DOM capture.

The exporter saves artifact sources, not arbitrary binary uploads or generated DOCX/XLSX/PDF files: those remain referenced in the conversation. Browser print destination, headers and footers must be configured manually.

## Development and tests

The pasteable file includes a generated support block. Edit `src/artifact-core.cjs`, `src/artifact-browser.js` or the vendored renderer as appropriate, then rebuild. The remainder of `print-cloud-chat.js` is maintained directly.

```sh
node scripts/build.cjs
node scripts/build.cjs --check
node --check 'Claude printing script/print-cloud-chat.js'
node --test tests/artifact-core.test.cjs tests/api.test.cjs
```

Browser tests need Chromium, `pdftotext` (Poppler), and the same pinned npm packages installed by `.github/workflows/test.yml`. They run without a Claude account. API/CDN routes use fixtures and locally served real Babel, React and Mermaid packages; the tests never access a live conversation.

```sh
node --test tests/expansion.test.cjs tests/artifacts.test.cjs
```

Set `CHROMIUM_PATH` when using an existing Chromium executable. GitHub Actions installs the test dependencies and runs reconstruction, archive, expansion, sandbox isolation, side-panel and actual PDF pagination checks.

See [third-party notices](../THIRD_PARTY_NOTICES.md) for the bundled Markdown renderer's MIT license and design references.
