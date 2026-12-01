'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const Core=require('../src/artifact-core.cjs')();
const message=(id,parent,content,index=0)=>({uuid:id,parent_message_uuid:parent,sender:'assistant',content,index});
const command=input=>({type:'tool_use',name:'artifacts',input});
const create=(content='first',extra={})=>command({command:'create',id:'report',title:'Report',type:'text/markdown',content,...extra});
const svg=fs.readFileSync(path.join(__dirname,'fixtures/visualize-sorting-network.svg'),'utf8');

test('selects the active branch before replaying artifact commands',()=>{
  const chat={current_leaf_message_uuid:'chosen',chat_messages:[
    message('root',null,[create()]),
    message('discarded','root',[command({command:'rewrite',id:'report',content:'WRONG BRANCH'})],1),
    message('chosen','root',[command({command:'update',id:'report',old_str:'first',new_str:'correct'})],2)]};
  const result=Core.reconstruct(chat);
  assert.equal(result.branchComplete,true);assert.equal(result.latest[0].content,'correct');
  assert.deepEqual(result.messages.map(x=>x.uuid),['root','chosen']);
});

test('replays create, edits, deletion and rewrite as immutable versions',()=>{
  const result=Core.reconstruct({chat_messages:[message('a',null,[create('one two')]),
    message('b','a',[command({command:'update',id:'report',old_str:'two',new_str:'three'})]),
    message('c','b',[command({command:'update',id:'report',old_str:'one ',new_str:''})]),
    message('d','c',[command({command:'rewrite',id:'report',content:'final'})])]});
  assert.deepEqual(result.versions.map(x=>x.content),['one two','one three','three','final']);
  assert.deepEqual(result.versions.map(x=>x.version),[1,2,3,4]);
  assert.equal(result.latest[0].title,'Report');
});

test('retains an unapplied edit and never presents it as the entire source',()=>{
  const result=Core.reconstruct({chat_messages:[message('a',null,[command({command:'update',id:'missing',old_str:'a',new_str:'partial fragment'})])]});
  assert.equal(result.latest[0].partial,true);assert.equal(result.latest[0].content,'');
  assert.equal(result.latest[0].unappliedEdit.new_str,'partial fragment');
});

test('rejects ambiguous replacements unless replace_all is explicit',()=>{
  for(const replace_all of [false,true]) {
    const result=Core.reconstruct({chat_messages:[message('a',null,[create('x x')]),
      message('b','a',[command({command:'update',id:'report',old_str:'x',new_str:'y',replace_all})])]});
    assert.equal(result.latest[0].partial,!replace_all);
    assert.equal(result.latest[0].content,replace_all?'y y':'x x');
  }
});

test('a full rewrite recovers from a failed edit without altering earlier versions',()=>{
  const result=Core.reconstruct({chat_messages:[message('a',null,[create('base')]),
    message('b','a',[command({command:'update',id:'report',old_str:'missing',new_str:'fragment'})]),
    message('c','b',[command({command:'rewrite',id:'report',content:'recovered'})])]});
  assert.equal(result.versions[1].partial,true);assert.equal(result.latest[0].partial,false);
  assert.equal(result.latest[0].content,'recovered');
});

test('later edits retain earlier unapplied patches in the latest source manifest',()=>{
  const result=Core.reconstruct({chat_messages:[message('a',null,[create('base')]),
    message('b','a',[command({command:'update',id:'report',old_str:'missing',new_str:'lost fragment'})]),
    message('c','b',[command({command:'update',id:'report',old_str:'base',new_str:'changed'})])]});
  assert.equal(result.latest[0].partial,true);
  assert.equal(result.latest[0].unappliedEdits[0].new_str,'lost fragment');
  assert.equal(result.latest[0].content,'changed');
});

test('unknown artifact commands remain available for source recovery',()=>{
  const input={command:'future-command',id:'future',content:'RAW_SOURCE'};
  const result=Core.reconstruct({chat_messages:[message('a',null,[command(input)])]});
  assert.equal(result.problems.length,1);assert.deepEqual(result.unhandledCommands[0].input,input);
});

test('fails closed for missing branch parents, cycles and ambiguous leaves',()=>{
  for(const chat of [
    {current_leaf_message_uuid:'a',chat_messages:[message('a','missing',[])]},
    {current_leaf_message_uuid:'b',chat_messages:[{uuid:'a',sender:'human'},{uuid:'b',sender:'assistant'}]},
    {current_leaf_message_uuid:'a',chat_messages:[message('a','b',[]),message('b','a',[])]},
    {chat_messages:[message('a',null,[]),message('b','a',[]),message('c','a',[])]}
  ]) assert.equal(Core.reconstruct(chat).branchComplete,false);
});

test('supports legacy artifacts and JSON tool arguments without duplicate legacy copies',()=>{
  const result=Core.reconstruct({chat_messages:[{uuid:'a',sender:'assistant',content:[
    {type:'text',text:'<antArtifact identifier="legacy" title="Diagram" type="image/svg+xml"><svg><text>hi</text></svg></antArtifact>'},
    {type:'tool_use',name:'artifacts',input:JSON.stringify({command:'create',identifier:'modern',content:'modern'})},
    {type:'text',text:'<antArtifact identifier="modern">duplicate</antArtifact>'}
  ]}]});
  assert.equal(result.latest.length,2);assert.equal(result.latest[0].kind,'svg');
  assert.equal(result.latest[1].content,'modern');
});

test('user text and fenced examples are preserved instead of becoming artifacts',()=>{
  const example='<antArtifact identifier="example">Keep this example</antArtifact>';
  const human={uuid:'human',sender:'human',content:[{type:'text',text:example}]};
  const result=Core.reconstruct({chat_messages:[human,message('assistant','human',[{type:'text',text:'```html\n'+example+'\n```'}])]});
  assert.equal(result.latest.length,0);
  assert.equal(Core.stripLegacy('```html\n'+example+'\n```'),'```html\n'+example+'\n```');
});

test('fences inside a genuine legacy artifact do not hide a later artifact',()=>{
  const text='<antArtifact identifier="first" type="text/markdown">```js\ncode\n```</antArtifact>\n<antArtifact identifier="second">second source</antArtifact>';
  const result=Core.reconstruct({chat_messages:[message('a',null,[{type:'text',text}])]});
  assert.equal(result.latest.length,2);assert.equal(result.latest[0].content,'```js\ncode\n```');
  assert.equal(result.latest[1].content,'second source');
});

test('recognizes structured share response wrappers',()=>{
  const chat={name:'Shared chat',chat_messages:[]};
  assert.equal(Core.conversation({data:{chat_snapshot:chat}}),chat);
  assert.equal(Core.conversation({unknown:'no messages'}),null);
});

test('classifies artifact types and creates safe source filenames',()=>{
  assert.equal(Core.kind('application/vnd.ant.react'),'react');
  assert.equal(Core.kind('application/vnd.ant.mermaid'),'mermaid');
  assert.equal(Core.kind('application/vnd.ant.code','tsx'),'react');
  const filename=Core.filename({title:'../../Informe: año',id:'a/b',version:2,kind:'markdown'});
  assert.ok(!/[\\/:]/.test(filename));assert.ok(filename.endsWith('-v2.md'));
});

test('recovers visualize SVG inputs without a legacy artifact command',()=>{
  for(const [name,key,titleKey] of [['visualize','svg','title'],['mcp__diagrams__visualize','svg_code','name'],['visualizer.visualise','html_code','title']]) {
    const block={type:'tool_use',id:'call',name,input:{[titleKey]:'Red ordenamiento 5 elementos',[key]:svg}};
    const result=Core.reconstruct({chat_messages:[message('a',null,[block])]});
    assert.equal(result.latest.length,1);assert.equal(result.latest[0].content,svg);
    assert.equal(result.latest[0].kind,'svg');assert.equal(result.latest[0].visualization,true);
    assert.equal(result.latest[0].title,'Red ordenamiento 5 elementos');assert.deepEqual(result.problems,[]);
  }
});

test('recovers MCP visualization arguments and matching structured or resource results',()=>{
  const block={type:'mcp_tool_use',id:'call',name:'mcp__visualize',arguments:JSON.stringify({title:'Diagram'})};
  for(const output of [
    {structuredContent:{svg}},
    {content:[{type:'text',text:JSON.stringify({svg})}]},
    {content:[{type:'resource',resource:{mimeType:'image/svg+xml',text:svg}}]}
  ]) {
    const result=Core.reconstruct({chat_messages:[message('a',null,[block]),
      message('b','a',[{type:'mcp_tool_result',tool_use_id:'call',...output}])]});
    assert.equal(result.latest.length,1);assert.equal(result.latest[0].content,svg);
    assert.equal(result.latest[0].messageId,'a');assert.deepEqual(result.problems,[]);
  }
});

test('a visualize input and its matching result produce a single source version',()=>{
  const result=Core.reconstruct({chat_messages:[message('a',null,[
    {type:'tool_use',name:'visualize',id:'call',input:{html_code:svg}},
    {type:'tool_result',tool_use_id:'call',structuredContent:{svg}}
  ])]});
  assert.equal(result.versions.length,1);assert.equal(result.latest[0].content,svg);
});

test('recovers show_widget HTML fragments, scripts and canvas without requiring an SVG',()=>{
  const html='<style>canvas{width:100%}</style><div>Stateful widget</div><canvas></canvas><script>window.value=45</script>';
  for(const name of ['show_widget','visualize.show_widget','mcp__visualize__show_widget']) {
    const block={type:'tool_use',id:'widget',name,input:{title:'MVC',widget_code:html}};
    const result=Core.reconstruct({chat_messages:[message('a',null,[block])]});
    assert.equal(result.latest.length,1);assert.equal(result.latest[0].content,html);
    assert.equal(result.latest[0].kind,'html');assert.equal(result.latest[0].widget,true);
    assert.equal(result.latest[0].visualization,true);assert.deepEqual(result.problems,[]);
  }
});

test('recovers show_widget HTML from JSON arguments and a matching tool result',()=>{
  const block={type:'mcp_tool_use',id:'widget',name:'mcp__visualize__show_widget',arguments:JSON.stringify({title:'MVC'})};
  const html='<form><label>System <input type="checkbox"></label><button>Attack</button></form>';
  const result=Core.reconstruct({chat_messages:[message('a',null,[block]),message('b','a',[
    {type:'mcp_tool_result',tool_use_id:'widget',content:[{type:'text',text:JSON.stringify({html_code:html})}]}
  ])]});
  assert.equal(result.latest[0].content,html);assert.equal(result.latest[0].widget,true);
  assert.equal(result.latest[0].messageId,'a');assert.deepEqual(result.problems,[]);
});

test('a missing show_widget source is retained as an explicit incomplete tool call',()=>{
  const block={type:'tool_use',id:'widget',name:'show_widget',input:{title:'MVC'}};
  const result=Core.reconstruct({chat_messages:[message('a',null,[block])]});
  assert.equal(result.latest.length,0);assert.equal(result.problems.length,1);
  assert.deepEqual(result.unhandledCommands[0].block,block);
});

test('unknown visualization source is retained and marked incomplete',()=>{
  const block={type:'tool_use',name:'visualize',id:'call',input:{title:'Diagram',url:'https://example.invalid/diagram'}};
  const result=Core.reconstruct({chat_messages:[message('a',null,[block])]});
  assert.equal(result.latest.length,0);assert.equal(result.problems.length,1);
  assert.deepEqual(result.unhandledCommands[0].block,block);
});

test('quoted SVG and unrelated tools are not treated as visualize calls',()=>{
  const result=Core.reconstruct({chat_messages:[message('a',null,[
    {type:'text',text:'```svg\n'+svg+'\n```'},
    {type:'tool_use',name:'web_search',input:{svg}},
    {type:'tool_result',tool_use_id:'unrelated',content:[{type:'text',text:svg}]}
  ])]});
  assert.equal(result.latest.length,0);assert.deepEqual(result.problems,[]);
});

test('source ZIP is readable by Python zipfile and preserves Unicode and empty content',()=>{
  const parts=Core.zip([{name:'artifacts/añó.svg',content:'<svg>✓</svg>'},{name:'empty.txt',content:''}]);
  const result=spawnSync('python3',['-c','import io,sys,zipfile,json; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); print(json.dumps({n:z.read(n).decode() for n in z.namelist()}))'],{input:Buffer.concat(parts.map(x=>Buffer.from(x))),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),{'artifacts/añó.svg':'<svg>✓</svg>','empty.txt':''});
});

test('vendored Markdown preserves tables, nested lists, code and escapes raw HTML',()=>{
  const context=vm.createContext({self:{}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../vendor/artifact-markdown.js'),'utf8'),context);
  const html=context.self.ArtifactMD.render('# Title\n\n| A | B |\n|---|---|\n| x | y |\n\n- outer\n  - inner\n\n```js\nconst x = "<script>";\n```\n\n<script>alert(1)</script>');
  assert.match(html,/<table>/);assert.match(html,/<h1/);assert.match(html,/<ul>/);
  assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
});
