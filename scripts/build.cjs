'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const file = path.join(root, 'Claude printing script/print-cloud-chat.js');
const start = '  // BEGIN GENERATED ARTIFACT SUPPORT';
const end = '  // END GENERATED ARTIFACT SUPPORT';
const factory = require('../src/artifact-core.cjs');
const markdown = fs.readFileSync(path.join(root, 'vendor/artifact-markdown.js'),'utf8');
const runtime = fs.readFileSync(path.join(root, 'src/artifact-browser.js'),'utf8');
const license = fs.readFileSync(path.join(root,'vendor/LICENSE-artifact-markdown'),'utf8');
const notice = license.trimEnd().replace(/\*\//g,'* /').split('\n').map(line=>line?'   * '+line:'   *').join('\n');
const generated = `${start}\n  /* Vendored Markdown renderer (MIT).\n${notice}\n   */\n  const Core = (${factory.toString()})();\n  const Markdown = (() => { const self = {};\n${markdown}\nreturn self.ArtifactMD; })();\n${runtime}\n${end}`;
const source = fs.readFileSync(file,'utf8');
const at = source.indexOf(start), until = source.indexOf(end,at);
if (at < 0 || until < at) throw Error('Missing generated support markers.');
const result = source.slice(0,at) + generated + source.slice(until+end.length);
if (process.argv.includes('--check')) {
  if (source !== result) { console.error('Console bundle is stale: run node scripts/build.cjs'); process.exitCode=1; }
} else fs.writeFileSync(file,result);
