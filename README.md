# Claude2PDF

### [Printing guide and options](./Claude%20printing%20script/README.md)

**[Open `print-cloud-chat.js`](./Claude%20printing%20script/print-cloud-chat.js)**

Export Claude conversations and versioned artifacts to a multipage PDF, using a white A4 layout and 5 mm margins by default. Structured conversation recovery supplements rich DOM capture. HTML, SVG, React and Mermaid artifacts have dedicated rendering paths, and original artifact sources can be saved as a ZIP from the preview.

1. (Optional but recommended) Read the repo JS code if you can, have the time and understand what's happening before continuing. Just good practice.
2. Open the conversation at [claude.ai](https://claude.ai/).
3. Open **Developer Tools → Console** (`F12` → Console, or `Ctrl + Shift + J`; macOS: `⌘ + Option + J`)
4. Click the `>` input and write `allow pasting`. Press Enter. Chrome sometimes won't let you paste random code (for safety reasons).
5. Click the `>` input and paste the code from the javascript file.
7. Edit the `printClaudePDF({ ... })` options **at the bottom** of the script you just pasted.
8. Press **Enter**
9. The script automatically opens a **loading tab**, reads the original conversation (it will take a while, it's functional not necessarily efficient), and opens the browser **Print** dialog.
10. Choose **Save as PDF**.
11. In print settings, disable **Headers and footers** and enable **Background graphics**.
12. Print 😄

## v10 artifact export

- Recover artifact sources and versions from the active conversation branch.
- Render supported visual artifacts in isolated frames, then flatten them for pagination.
- Print mounted `show_widget` diagrams in their current state, keeping switches, values, controls and a static animation frame without reloading the widget.
- Keep available source and diagnostics when a preview fails.
- Check message, expansion, artifact and resource completeness before automatic printing.
- Download original artifact sources and a version manifest from the preview.

[Options, dependencies, limits and tests](./Claude%20printing%20script/README.md).

## Other stuff...

Please, feel free to read, audit and point out bugs, errors, etc.

Sorry, this code was made mainly by AI. Too lazy for this task. 

## License

[MIT - LICENCE](./LICENCE).
