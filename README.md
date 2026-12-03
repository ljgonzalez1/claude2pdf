# Claude2PDF

### [Printing guide and options](./Claude%20printing%20script/README.md)

**[Open `print-cloud-chat.js`](./Claude%20printing%20script/print-cloud-chat.js)**

Export Claude conversations and versioned artifacts to a multipage PDF, using a white A4 layout and 5 mm margins by default. Structured conversation recovery supplements rich DOM capture. HTML, SVG, React and Mermaid artifacts have dedicated rendering paths, and original artifact sources can be saved as a ZIP from the preview.

1. (Optional but recommended) Read the repo JS code if you can, have the time and understand what's happening before continuing. Just good practice.
2. Open the conversation at [claude.ai](https://claude.ai/).
3. Open **Developer Tools → Console** (`F12` → Console, or `Ctrl + Shift + J`; macOS: `⌘ + Option + J`).
4. If Chrome blocks pasting, click the `>` input and type `allow pasting` only if you understand the code you intend to run. Press Enter.
5. Choose how to run the script:
   1. **Recommended — manual copy and paste:** Open [`print-cloud-chat.js`](./Claude%20printing%20script/print-cloud-chat.js), review the code, copy it in full and paste it into the console. Edit the `printClaudePDF({ ... })` options **at the bottom** of the script if desired, then press **Enter**.
   2. **Faster and easier, but not recommended — remote execution:** Please read the code or at least inspect the [raw JavaScript file](https://raw.githubusercontent.com/ljgonzalez1/claude2pdf/refs/heads/master/Claude%20printing%20script/print-cloud-chat.js) and verify that the URL points to the intended file before proceeding. Don't trust strangers. This command downloads and executes the current script from the mutable `master` branch in your signed-in Claude session, using the options already set at the bottom of the file. The file may change after you review it.

      ```javascript
      await fetch("https://raw.githubusercontent.com/ljgonzalez1/claude2pdf/refs/heads/master/Claude%20printing%20script/print-cloud-chat.js").then(response => {
        if (!response.ok) throw new Error("Download failed: " + response.status);
        return response.text();
      }).then(source => (0, eval)(source));
      ```

      Paste the command into the console and press **Enter**. Browser security policies or popup restrictions may prevent remote execution; if it fails, use the recommended manual method instead. Do not disable browser security protections.
6. The script automatically opens a **loading tab**, reads the original conversation (it will take a while, it's functional not necessarily efficient), and opens the browser **Print** dialog, provided automatic printing is enabled and the export meets your completeness settings.
7. Choose **Save as PDF**.
8. In print settings, disable **Headers and footers** and enable **Background graphics**.
9. Print 😄

## v10 artifact export

- Recover artifact sources and versions from the active conversation branch.
- Render supported visual artifacts in isolated frames, then flatten them for pagination.
- Print mounted `show_widget` diagrams in their current state, keeping switches, values, controls and a static animation frame without reloading the widget.
- Keep available source and diagnostics when a preview fails.
- Check message, expansion, artifact and resource completeness before automatic printing.
- Download original artifact sources and a version manifest from the preview.

[Options, dependencies and limits](./Claude%20printing%20script/README.md).

## Other stuff...

Please, feel free to read, audit and point out bugs, errors, etc.

Sorry, this code was made mainly by AI. Too lazy for this task. 

## License

[MIT - LICENCE](./LICENCE).
