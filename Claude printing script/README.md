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

Edit the `printClaudePDF({ ... })` call at the bottom of the JavaScript file before pasting the entire file into the console. Every option is optional: omitted keys use the internal defaults listed below. All names and enumerated string values are case-sensitive. Booleans must be actual `true` or `false`, not strings. Numeric options accept only integers in the stated inclusive ranges; times are in milliseconds (1,000 ms = 1 second). Invalid values and unknown keys are rejected before the preview opens.

### Configuration currently shipped at the bottom of the script

```javascript
printClaudePDF({
  page: "Legal",
  margin: "6mm",
  theme: "light",
  scan: true,
  retries: 3,
  expand: true,
  expandDelay: 80,
  expandWait: 110,
  expandRetries: 3,
  allowPartial: true,
  printAutomatically: true
})
```

The shipped call overrides the internal defaults for `page` (Legal instead of A4), `margin` (6mm instead of 5mm), `expandWait` (110 instead of 100 ms) and `allowPartial` (true instead of false). In particular, the shipped call may print an incomplete export automatically; set `allowPartial: false` to require completeness for automatic printing.

### Complete option reference

Defaults in these tables refer to the internal defaults, not the overrides in the shipped call above.

#### Page layout and appearance

| Option | Default | Accepted values | Effect |
|---|---|---|---|
| `page` | `"A4"` | `"A3"`, `"A4"`, `"A5"`, `"Letter"`, `"Legal"` | Paper size for the PDF. The value is case-sensitive. |
| `margin` | `"5mm"` | CSS length string; see below | Sets top, right, bottom and left page margins. |
| `landscape` | `false` | `true` / `false` | `true`: landscape (horizontal); `false`: portrait (vertical). |
| `theme` | `"light"` | `"light"`, `"dark"`, `"current"` | `light`: white page; `dark`: dark page; `current`: uses Claude's current theme, falling back to the browser's preferred color scheme. |
| `title` | `true` | `true` / `false` | `true`: include the conversation title as an H1; `false`: omit it. |
| `showMessageRoles` | `true` | `true` / `false` | `true`: label messages You or Claude; `false`: omit those labels. |
| `copySiteStyles` | `true` | `true` / `false` | `true`: copy Claude's stylesheets when possible; `false`: use the exporter's styles without copying the site's stylesheets. |

#### Conversation recovery and scrolling

| Option | Default | Accepted values | Effect |
|---|---|---|---|
| `dataSource` | `"auto"` | `"auto"`, `"dom"`, `"api"` | See the three capture modes below. |
| `apiTimeout` | `10000` | Integer 1–60,000 ms | Total time budget for recovering the conversation from the API, not a timeout for the entire export. |
| `scan` | `true` | `true` / `false` | `true`: scroll to collect virtualized messages; `false`: skip full-history scrolling. API recovery can still retrieve additional messages in auto mode. |
| `scrollDelay` | `250` | Integer 0–10,000 ms | Delay between scroll steps, allowing new content to mount. Increase if the page loads slowly. |
| `retries` | `3` | Integer 0–6 | Additional full-history scan passes after the first one, if needed. A value of 0 allows just the initial pass. |
| `maxScrollSteps` | `18000` | Integer 1–100,000 | Maximum number of scroll steps per pass. A low limit can leave messages uncaptured. |

#### Expanding hidden content

| Option | Default | Accepted values | Effect |
|---|---|---|---|
| `expand` | `true` | `true` / `false` | `true`: open recognized nested disclosures, reasoning, tool steps and show-more controls; `false`: do not expand them. |
| `expandDelay` | `80` | Integer 0–10,000 ms | Minimum wait after each expansion click. |
| `expandWait` | `100` | Integer 0–60,000 ms | Required period without DOM changes before checking for nested controls or capturing a message. |
| `expandRetries` | `3` | Integer 0–10 | Additional attempts per control when clicks do not reveal more content. |
| `maxExpansionClicks` | `18000` | Integer 0–100,000 | Maximum total expansion clicks during an export; 0 prevents expansion clicks. |

#### Artifacts and visualizations

| Option | Default | Accepted values | Effect |
|---|---|---|---|
| `captureArtifacts` | `true` | `true` / `false` | `true`: recover artifact sources, versions and accessible rendered state; `false`: omit artifact export. |
| `artifactWait` | `15000` | Integer 0–60,000 ms | Timeout for each isolated artifact render, not all artifacts combined. Timeouts are reported as incomplete; 0 schedules an immediate timeout. |
| `artifactSettle` | `300` | Integer 0–10,000 ms | Required period of DOM quiet after artifact fonts and images load, before taking a rendered snapshot. |
| `artifactVersions` | `"latest"` | `"latest"`, `"all"` | Select the latest reconstructed version of each artifact or every reconstructed version, both for printing and the source ZIP. |
| `artifactMode` | `"rendered"` | `"rendered"`, `"source"`, `"both"` | `rendered`: visual preview; `source`: original source without executing it; `both`: preview plus original source. Code artifacts are already printed as source; failed previews retain their source. |
| `artifactScripts` | `true` | `true` / `false` | Controls execution of recovered artifact scripts in the isolated renderer. `false` disables source scripts; it does not disable all exporter rendering code or the original mounted-widget path. |
| `artifactLibraries` | `true` | `true` / `false` | `true`: allow the exporter to load optional pinned libraries such as React, Babel and Mermaid when needed; `false`: do not load those runtimes. This is not a universal network-blocking option. |
| `preserveWidgetState` | `true` | `true` / `false` | `true`: preserve the current state of recognized mounted widgets when supported by the browser and matched to the API; `false`: render recovered source from its initial state. See widget requirements above. |
| `maxArtifactPreviews` | `400` | Integer 0–5,000 | Limits visual previews and embedded frame capture. Sources remain available when a preview is omitted. 0 prevents visual previews. |

#### Completeness, output and diagnostics

| Option | Default | Accepted values | Effect |
|---|---|---|---|
| `allowPartial` | `false` | `true` / `false` | `true`: permit automatic printing even when content is incomplete; `false`: stop automatic printing on incomplete export, while leaving manual partial printing available. |
| `printAutomatically` | `true` | `true` / `false` | `true`: open the print dialog when export is ready, subject to allowPartial; `false`: leave the preview open for manual printing. |
| `imageWait` | `14000` | Integer 0–120,000 ms | Maximum wait for images in the printable document to load. Pending or failed images are reported; 0 provides no intentional extra wait. |
| `debug` | `false` | `true` / `false` | `true`: verbose console logging; `false`: normal logging and diagnostics. Does not disable the progress table. |
| `light` | — (alias) | Boolean (legacy alias) | Deprecated. `true` maps to theme light; `false` to theme dark. If theme is also supplied, the two values must agree. Prefer theme. |

### Margin syntax

Supply a string containing one to four nonnegative CSS lengths with units `mm`, `cm`, `pt`, `in` or `px`. The unitless value `0` is also accepted.

| Example | Meaning |
|---|---|
| `"0"` | All margins zero |
| `"5mm"` | 5 mm on all sides |
| `"5mm 8mm"` | Top/bottom 5 mm; left/right 8 mm |
| `"5mm 8mm 10mm"` | Top 5 mm; left/right 8 mm; bottom 10 mm |
| `"5mm 8mm 10mm 6mm"` | Top 5 mm; right 8 mm; bottom 10 mm; left 6 mm |

Negative lengths, percentages, unitless nonzero numbers and CSS expressions are not accepted.

### Capture modes

- `dataSource: "auto"`: combines rich DOM capture with conversation API recovery and falls back to DOM if the API is unavailable.
- `dataSource: "dom"`: does not request the conversation API. Captures the DOM, including messages mounted through scrolling if enabled, but cannot verify undiscovered artifacts.
- `dataSource: "api"`: reconstructs the conversation from the API without scanning the transcript; rich formatting may differ from the original DOM and an unavailable API is an error.

When a supported mounted widget is recognized, the exporter can skip history scrolling to avoid resetting the widget and use the verified API branch instead.

### Useful configuration examples

Prioritize completeness and review the preview manually:

```javascript
printClaudePDF({
  dataSource: "auto",
  captureArtifacts: true,
  artifactVersions: "all",
  artifactMode: "both",
  allowPartial: false,
  printAutomatically: false
});
```

Export artifact sources without running recovered artifact code:

```javascript
printClaudePDF({
  captureArtifacts: true,
  artifactMode: "source",
  artifactScripts: false,
  artifactLibraries: false,
  allowPartial: false
});
```

Use only the DOM and skip automatic printing:

```javascript
printClaudePDF({
  dataSource: "dom",
  printAutomatically: false
});
```

### Console helpers

After the script has been loaded, run:

```javascript
printClaudePDF.help();                       // Display all options and valid values.
printClaudePDF.defaults;                     // Inspect the internal defaults.
printClaudePDF.validate({ page: "A4" });     // Validate options without printing.
```

During an active export, `cancelClaudePDF()` cancels it. During a mounted-widget print preparation, `restoreClaudePDF()` restores the original conversation if necessary.

Recognized controls are expanded one at a time and re-queried after every render. The scanner preserves delayed/remounted messages, handles repeated control labels, and reports stuck controls or budgets.

## Rendering dependencies and limits

The console file includes its own reconstruction and Markdown code. React and Mermaid rendering optionally fetch pinned runtimes from public CDNs: React/React DOM 18.3.1, Babel 7.26.9, Mermaid 11.4.1; React artifacts can also use lucide-react 0.468.0, Recharts 2.15.0, D3 7.9.0 and Lodash 4.17.21. Tailwind 3.4.17 is loaded for React artifacts that use `className`. HTML artifacts can load the resources their own source requests. The exporter does not upload chat content to a conversion service. Artifact code can itself make network requests from its isolated renderer.

Custom imports such as `@/components/ui/*`, unavailable backends, authenticated external assets and unsupported runtime APIs may prevent a render. The source is retained with an explicit failure. Disable `artifactLibraries` to prevent the exporter from loading its optional runtimes, or use source mode for an export that executes no artifact code. `artifactScripts: false` strips source scripts; a document that depended on them is reported as potentially incomplete.

A printed PDF represents one static application state, including the visible diagram and animation frame. It cannot play animations or offer interactive controls; hidden tabs, offscreen content inside a widget and other possible interactions are not captured by the mounted-widget path. Keep the source ZIP for reuse. Recovered sources cannot restore versions or data no longer provided by Claude. Snapshots may differ in custom fonts, pseudo-elements, shadow DOM or nested embeds; detected unavailable content is reported. Markdown rendering is intentionally limited and does not independently typeset TeX. Existing rendered math can survive rich DOM capture.

The exporter saves artifact sources, not arbitrary binary uploads or generated DOCX/XLSX/PDF files: those remain referenced in the conversation. Browser print destination, headers and footers must be configured manually.

## Standalone script

`print-cloud-chat.js` is the complete, directly editable console script. No build step, Node.js installation or additional repository files are required to run it. The optional rendering libraries described above are loaded only when needed.

See [third-party notices](../THIRD_PARTY_NOTICES.md) for the bundled Markdown renderer's MIT license and design references.
