'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {chromium}=require('playwright');
const {buildSync}=require('esbuild');
const source=fs.readFileSync(path.join(__dirname,'../Claude printing script/print-cloud-chat.js'),'utf8');
const definition=source.slice(0,source.lastIndexOf('\nprintClaudePDF({'));
const sortingNetwork=fs.readFileSync(path.join(__dirname,'fixtures/visualize-sorting-network.svg'),'utf8');
const widgetHTML=fs.readFileSync(path.join(__dirname,'fixtures/show-widget-state.html'),'utf8');
const modules=new Map();
function library(url) {
  if(url.hostname==='cdn.jsdelivr.net' && url.pathname==='/npm/@babel/standalone@7.26.9/babel.min.js') {
    return fs.readFileSync(require.resolve('@babel/standalone/babel.min.js'),'utf8');
  }
  if(url.hostname==='cdn.jsdelivr.net' && url.pathname.startsWith('/npm/mermaid@11.4.1/dist/')) {
    const dist=path.dirname(require.resolve('mermaid'));
    const file=path.resolve(dist,url.pathname.slice('/npm/mermaid@11.4.1/dist/'.length));
    if(file.startsWith(dist+path.sep) && fs.existsSync(file)) return fs.readFileSync(file,'utf8');
  }
  if(url.hostname==='esm.sh' && (url.pathname==='/react@18.3.1' || url.pathname==='/react-dom@18.3.1/client')) {
    if(!modules.has(url.pathname)) {
      const isReact=url.pathname.startsWith('/react@');
      const entry=require.resolve(isReact?'react':'react-dom/client');
      const code=isReact ? `export * from ${JSON.stringify(entry)};export {default} from ${JSON.stringify(entry)};`
        : `import dom from ${JSON.stringify(entry)};export const createRoot=dom.createRoot;export const hydrateRoot=dom.hydrateRoot;`;
      modules.set(url.pathname,buildSync({stdin:{contents:code,resolveDir:path.dirname(entry)},bundle:true,write:false,
        format:'esm',platform:'browser',external:isReact?[]:['react'],define:{'process.env.NODE_ENV':'"production"'},
        banner:isReact?undefined:{js:'import React from "react";const require=name=>{if(name==="react")return React;throw Error("Unsupported test dependency: "+name)};'}}).outputFiles[0].text);
    }
    return modules.get(url.pathname);
  }
  return null;
}
let browser;
before(async()=>{browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']})});
after(async()=>{await browser?.close()});

const artifact=(content,type='text/html',id='document')=>({type:'tool_use',name:'artifacts',input:{command:'create',id,title:'Artifact document',type,content}});
const msg=(content,id='assistant',parent=null,sender='assistant')=>({uuid:id,parent_message_uuid:parent,sender,content});
async function run(messages,{options={},html='',setup,preparePage,apiStatus=200,csp='',widget=''}={}) {
  const context=await browser.newContext();
  const page=await context.newPage();
  const diagnostics=[];
  page.on('console',message=>diagnostics.push(message.text()));
  page.on('pageerror',error=>diagnostics.push(error.message));
  page.on('requestfailed',request=>diagnostics.push(request.url()+': '+request.failure()?.errorText));
  const chat={uuid:'test',name:'Artifact test',current_leaf_message_uuid:messages.at(-1)?.uuid,chat_messages:messages};
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/chat/test') return route.fulfill({contentType:'text/html',headers:csp?{'content-security-policy':csp}:{},body:`<!doctype html><html><head><title>Test chat</title></head><body>${html}</body></html>`});
    if(url.pathname==='/api/organizations') return route.fulfill({json:[{uuid:'org'}]});
    if(url.pathname.startsWith('/api/organizations/org/chat_conversations/')) return route.fulfill({status:apiStatus,json:chat});
    if(url.hostname==='widget.claudemcpcontent.com' && url.pathname==='/mcp_apps') return route.fulfill({contentType:'text/html',body:widget});
    const code=library(url);
    if(code!==null) return route.fulfill({contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:code});
    return route.abort();
  });
  try {
    await page.goto('https://claude.ai/chat/test');
    if(setup) await page.evaluate(setup);
    if(preparePage) await preparePage(page);
    // Match execution from DevTools Console; injecting an unnonced script tag
    // would itself be blocked by the inherited-CSP fixture before export starts.
    await page.evaluate(definition);
    const popupEvent=page.waitForEvent('popup').catch(()=>null);
    const result=await page.evaluate(async options=>{
      window.printCalls=0;
      window.print=()=>{window.printCalls++};window.focus=()=>{};
      const open=window.open.bind(window);
      window.open=(...args)=>{const output=open(...args);output.print=()=>{window.printCalls++};output.focus=()=>{};return output};
      const {window:output,downloadArtifacts,...result}=await printClaudePDF({dataSource:'api',scan:false,expand:false,copySiteStyles:false,
        artifactLibraries:false,artifactWait:4000,artifactSettle:100,imageWait:1000,printAutomatically:true,...options});
      return {...result,printed:window.printCalls};
    },options);
    const popup=await popupEvent;
    return {context,page,popup,result};
  } catch(error){await context.close();throw Error(error.message+'\nBrowser diagnostics: '+diagnostics.slice(-15).join('\n'))}
}
const row=content=>`<div data-testid="transcript-list"><section data-testid="transcript-row" data-rs-index="0"><div data-reply-scope><div data-testid="assistant-message" aria-posinset="1" aria-setsize="1">${content}</div></div></section></div>`;
const widgetCall={type:'tool_use',id:'widget-call',name:'mcp__visualize__show_widget',input:{title:'MVC widget',widget_code:widgetHTML}};
const widgetFrame='<iframe id="mvc-widget" title="visualize: MVC widget" sandbox="allow-scripts" src="https://widget.claudemcpcontent.com/mcp_apps" style="width:800px;height:740px;border:0"></iframe>';
async function interactWithWidget(page) {
  const frame=page.frameLocator('#mvc-widget');
  await frame.locator('#system').check();
  for(let i=0;i<3;i++)await frame.locator('#attack').click();
  await frame.locator('#heal').click();
  await frame.locator('#speed').evaluate(input=>{input.value='8';input.dispatchEvent(new Event('input',{bubbles:true}))});
  await page.evaluate(()=>{
    window.originalWidget=document.getElementById('mvc-widget');window.widgetLoads=0;
    window.originalWidgetStyle=window.originalWidget.getAttribute('style');
    window.originalWidget.addEventListener('load',()=>window.widgetLoads++);
  });
  const iframe=page.frames().find(frame=>frame.url().includes('widget.claudemcpcontent.com'));
  await page.evaluate(id=>window.widgetBootId=id,await iframe.evaluate(()=>window.bootId));
}
async function assertWidgetRestored(state) {
  assert.equal(await state.page.locator('[data-cp-native-print-root]').count(),0);
  assert.equal(await state.page.locator('[data-testid="transcript-row"] #mvc-widget').count(),1);
  assert.equal(await state.popup.locator('#claude-pdf').count(),1);
  assert.deepEqual(await state.page.evaluate(()=>({same:document.getElementById('mvc-widget')===window.originalWidget,
    style:window.originalWidget.getAttribute('style')===window.originalWidgetStyle,loads:window.widgetLoads})),{same:true,style:true,loads:0});
  const frame=state.page.frames().find(frame=>frame.url().includes('widget.claudemcpcontent.com'));
  assert.equal(await frame.evaluate(()=>window.bootId),await state.page.evaluate(()=>window.widgetBootId));
  assert.equal(await frame.locator('#stats').innerText(),'Score: 45 | HP: 60');
  assert.equal(await frame.locator('#speed').inputValue(),'8');
  assert.equal(await frame.locator('#system').isChecked(),true);
}

test('show_widget HTML is recovered and rendered even without an SVG or a mounted frame',async()=>{
  const state=await run([msg([{...widgetCall,input:{title:'Canvas widget',widget_code:'<div id="widget">Waiting</div><canvas width="20" height="20"></canvas><script>document.getElementById("widget").textContent="HTML_WIDGET_READY";document.querySelector("canvas").getContext("2d").fillRect(0,0,20,20)</script>'}}])]);
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result));
    assert.equal(state.result.artifacts[0].snapshotState,'source-initial-state');
    assert.match(await state.popup.locator('.cp-artifact-view #widget').innerText(),/HTML_WIDGET_READY/);
    assert.equal(await state.popup.locator('.cp-artifact-view img').count(),1);
  } finally{await state.context.close()}
});

test('printing the original opaque widget preserves ON, score, HP, controls and vector labels in the PDF',async()=>{
  const state=await run([msg([widgetCall])],{html:row(widgetFrame),widget:widgetHTML,preparePage:interactWithWidget,
    options:{dataSource:'auto',scan:true,expand:true}});
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result));assert.equal(state.result.printed,1);
    assert.equal(state.result.printTarget,'conversation');assert.equal(state.result.artifacts[0].snapshotState,'current-widget');
    assert.equal(await state.page.locator('[data-cp-native-print-root] #mvc-widget').count(),1);
    const frame=state.page.frames().find(frame=>frame.url().includes('widget.claudemcpcontent.com'));
    assert.equal(await frame.locator('#stats').innerText(),'Score: 45 | HP: 60');
    assert.equal(await frame.locator('svg.running').count(),1);
    const pdf=await state.page.pdf({preferCSSPageSize:true,printBackground:true});
    const text=spawnSync('pdftotext',['-','-'],{input:pdf});assert.equal(text.status,0,text.stderr?.toString());
    for(const label of ['ON','Score: 45','HP: 60','Database','Infrastructure','DTO','Model','Controller','CLI view','2D view','MVC cycle complete','WIDGET_LAST_VISIBLE_MARKER']) {
      assert.ok(text.stdout.toString().includes(label),`${label} missing from PDF:\n${text.stdout}`);
    }
    assert.doesNotMatch(text.stdout.toString(),/Embedded artifact could not be recovered/);
    await assertWidgetRestored(state);
  } finally{await state.context.close()}
});

test('mounted widget capture uses API history without scrolling or expanding away its live state',async()=>{
  const state=await run([msg([widgetCall])],{html:'<div id="scrollbox" style="height:400px;overflow:auto"><div style="height:1000px"></div>'+row(widgetFrame)+'</div>',
    widget:widgetHTML,preparePage:async page=>{
      await interactWithWidget(page);
      await page.evaluate(()=>{
        const box=document.getElementById('scrollbox');box.scrollTop=600;window.scans=0;
        box.addEventListener('scroll',()=>{if(box.scrollTop<100){window.scans++;window.originalWidget.remove()}});
      });
    },options:{dataSource:'auto',scan:true,expand:true,printAutomatically:false}});
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result));assert.equal(state.result.printed,0);
    assert.equal(await state.page.evaluate(()=>window.scans),0);
    assert.equal(await state.page.locator('[data-testid="transcript-row"] #mvc-widget').count(),1);
    await state.popup.getByRole('button',{name:'Print / Save as PDF',exact:true}).click();
    await state.page.waitForSelector('[data-cp-native-print-root]');
    await state.page.waitForFunction(()=>window.printCalls===1);
    assert.equal(await state.page.evaluate(()=>window.printCalls),1);
    await state.page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    await assertWidgetRestored(state);
  } finally{await state.context.close()}
});

test('manual restoration returns a current widget after a print dialog is cancelled',async()=>{
  const state=await run([msg([widgetCall])],{html:row(widgetFrame),widget:widgetHTML,preparePage:interactWithWidget});
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result));
    await state.page.evaluate(()=>window.restoreClaudePDF());
    await assertWidgetRestored(state);
    await state.popup.getByRole('button',{name:'Print / Save as PDF',exact:true}).click();
    await state.page.waitForSelector('[data-cp-native-print-root]');
    await state.page.evaluate(()=>window.restoreClaudePDF());
    await assertWidgetRestored(state);
  } finally{await state.context.close()}
});

test('unsupported state preserving moves report an initial state preview and block automatic printing',async()=>{
  const state=await run([msg([widgetCall])],{html:row(widgetFrame),widget:widgetHTML,preparePage:async page=>{
    await interactWithWidget(page);
    await page.evaluate(()=>Object.defineProperty(Element.prototype,'moveBefore',{value:undefined,configurable:true}));
  }});
  try {
    assert.equal(state.result.complete,false);assert.equal(state.result.printed,0);assert.equal(state.result.printTarget,'preview');
    assert.equal(state.result.artifacts[0].snapshotState,'source-initial-state');
    assert.match(state.result.artifacts[0].errors.join(' '),/cannot preserve the current widget state/);
    await assertWidgetRestored(state);
  } finally{await state.context.close()}
});

test('source-only export leaves a mounted widget untouched',async()=>{
  const state=await run([msg([widgetCall])],{html:row(widgetFrame),widget:widgetHTML,preparePage:interactWithWidget,options:{artifactMode:'source'}});
  try {
    assert.equal(state.result.complete,true);assert.equal(state.result.printTarget,'preview');assert.equal(state.result.printed,1);
    assert.match(await state.popup.locator('.cp-artifact-source').innerText(),/window.bootId/);
    await assertWidgetRestored(state);
  } finally{await state.context.close()}
});

test('disabling widget state preservation explicitly renders its initial source state',async()=>{
  const state=await run([msg([widgetCall])],{html:row(widgetFrame),widget:widgetHTML,preparePage:interactWithWidget,options:{preserveWidgetState:false}});
  try {
    assert.equal(state.result.complete,true);assert.equal(state.result.printTarget,'preview');
    assert.equal(state.result.artifacts[0].snapshotState,'source-initial-state');
    assert.match(await state.popup.locator('.cp-artifacts #stats').innerText(),/Score: 0 \| HP: 100/);
    await assertWidgetRestored(state);
  } finally{await state.context.close()}
});

test('a widget unmounted after export stops printing and reports the lost state',async()=>{
  const state=await run([msg([widgetCall])],{html:row(widgetFrame),widget:widgetHTML,preparePage:interactWithWidget,options:{printAutomatically:false}});
  try {
    await state.page.evaluate(()=>window.originalWidget.remove());
    await state.popup.getByRole('button',{name:'Print / Save as PDF',exact:true}).click();
    await state.popup.getByText(/An interactive widget was unloaded/).waitFor();
    assert.equal(await state.page.evaluate(()=>window.printCalls),0);
    assert.equal(await state.page.locator('[data-cp-native-print-root]').count(),0);
    assert.equal(await state.popup.locator('#claude-pdf').count(),1);
  } finally{await state.context.close()}
});

test('API recovery exports a chat and artifact with no transcript DOM mounted',async()=>{
  const state=await run([msg([artifact('# Recovered document\n\n| A | B |\n|---|---|\n| x | y |','text/markdown')])]);
  try {
    assert.equal(state.result.complete,true);assert.equal(state.result.artifactsComplete,true);
    assert.equal(state.result.inventoryVerified,true);assert.equal(state.result.printed,1);
    assert.match(await state.popup.locator('.cp-artifacts').innerText(),/Recovered document/);
    assert.equal(await state.popup.locator('.cp-artifacts table').count(),1);
  } finally{await state.context.close()}
});

test('HTML runs in an isolated origin and its static result is flattened for printing',async()=>{
  const html='<html><body><p id="state">loading</p><canvas width="40" height="20"></canvas><script>try{parent.document.body.dataset.escaped="yes"}catch(e){};document.querySelector("canvas").getContext("2d").fillRect(0,0,20,20);setTimeout(()=>{document.getElementById("state").textContent="HYDRATED_ARTIFACT"},150)</script></body></html>';
  const state=await run([msg([artifact(html)])],{options:{artifactSettle:250}});
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));
    assert.match(await state.popup.locator('.cp-artifact-view #state').innerText(),/HYDRATED_ARTIFACT/);
    assert.equal(await state.popup.locator('iframe').count(),0);
    assert.equal(await state.popup.locator('.cp-artifact-view img').count(),1);
    assert.equal(await state.popup.evaluate(()=>document.body.dataset.escaped),undefined);
    assert.equal(await state.page.evaluate(()=>document.body.dataset.escaped),undefined);
  } finally{await state.context.close()}
});

test('a long HTML artifact reaches the last PDF page without iframe clipping',async()=>{
  const paragraphs=Array.from({length:140},(_,i)=>`<p>Artifact paragraph ${i}</p>`).join('');
  const state=await run([msg([artifact(`<html><body><h1>ARTIFACT_START_MARKER</h1>${paragraphs}<p>ARTIFACT_END_MARKER</p></body></html>`)])]);
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));
    const pdf=await state.popup.pdf({preferCSSPageSize:true,printBackground:true});
    const text=spawnSync('pdftotext',['-','-'],{input:pdf});
    assert.equal(text.status,0,text.stderr?.toString());
    assert.match(text.stdout.toString(),/ARTIFACT_START_MARKER/);
    assert.match(text.stdout.toString(),/ARTIFACT_END_MARKER/);
    assert.ok(text.stdout.toString().split('\f').length>3);
  } finally{await state.context.close()}
});

test('SVG artifacts keep a vector element in the print view',async()=>{
  const state=await run([msg([artifact(sortingNetwork,'image/svg+xml')])]);
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));
    assert.equal(await state.popup.locator('.cp-artifact-view svg').count(),1);
    assert.equal(await state.popup.locator('.cp-artifact-view canvas').count(),0);
    assert.equal(await state.popup.locator('.cp-artifact-view svg line').count(),14);
    assert.equal(await state.popup.locator('.cp-artifact-view svg circle').count(),18);
    const paint=await state.popup.locator('.cp-artifact-view svg line').evaluateAll(lines=>lines.map(line=>getComputedStyle(line).stroke));
    assert.ok(paint.every(color=>color==='rgb(32, 33, 36)'),JSON.stringify(paint));
    assert.equal(await state.popup.locator('.cp-artifact-view svg text.ts').first().evaluate(el=>getComputedStyle(el).fontSize),'14px');
    const pdf=await state.popup.pdf({preferCSSPageSize:true,printBackground:true});
    const text=spawnSync('pdftotext',['-','-'],{input:pdf});
    assert.equal(text.status,0,text.stderr?.toString());assert.match(text.stdout.toString(),/A\[0\]/);assert.match(text.stdout.toString(),/A\[4\]/);
    assert.doesNotMatch(pdf.toString('latin1'),/\/Subtype\s*\/Image\b/);
  } finally{await state.context.close()}
});

test('recovers an opaque visualize MCP frame from its API SVG source with fast expansion defaults',async()=>{
  const visualize={type:'tool_use',id:'visualize-call',name:'mcp__diagrams__visualize',input:{title:'Red ordenamiento 5 elementos',svg_code:sortingNetwork}};
  const state=await run([msg([{type:'text',text:'Network diagram'},visualize])],{
    html:row('<p>Network diagram</p><iframe title="visualize: Red ordenamiento 5 elementos" sandbox src="https://diagram.claudemcpcontent.com/mcp_apps?stable-origin=true"></iframe>'),
    options:{dataSource:'auto'}
  });
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result));
    assert.equal(state.result.crossOriginFrames,1);assert.equal(state.result.artifacts.length,1);
    assert.equal(state.result.options.expandWait,100);assert.equal(state.result.options.expandDelay,80);
    assert.equal(await state.popup.locator('iframe').count(),0);
    assert.equal(await state.popup.locator('.cp-artifacts svg').count(),1);
    assert.equal(await state.popup.locator('.cp-artifacts svg text').count(),14);
  } finally{await state.context.close()}
});

test('SVG fallback styles respect explicit source colors and text typography',async()=>{
  const svg=sortingNetwork.replace('style="','style="--t: rgb(180, 30, 40);').replace('<title>','<style>.ts{font-size:18px;fill:rgb(20,40,180)}</style><title>');
  const state=await run([msg([artifact(svg,'image/svg+xml')])]);
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));
    assert.equal(await state.popup.locator('.cp-artifact-view svg line').first().evaluate(el=>getComputedStyle(el).stroke),'rgb(180, 30, 40)');
    const textStyle=await state.popup.locator('.cp-artifact-view svg text').first().evaluate(el=>({fill:getComputedStyle(el).fill,size:getComputedStyle(el).fontSize}));
    assert.deepEqual(textStyle,{fill:'rgb(20, 40, 180)',size:'18px'});
  } finally{await state.context.close()}
});

test('an unrelated MCP app stays incomplete even when another SVG artifact is recovered',async()=>{
  const state=await run([msg([{type:'text',text:'Network diagram'},artifact(sortingNetwork,'image/svg+xml')])],{
    html:row('<p>Network diagram</p><iframe title="calendar: Schedule" sandbox src="https://calendar.claudemcpcontent.com/mcp_apps"></iframe>'),
    options:{dataSource:'auto'}
  });
  try{assert.equal(state.result.complete,false);assert.equal(state.result.printed,0);assert.equal(state.result.artifacts[0].complete,true)}finally{await state.context.close()}
});

test('unrenderable React and Mermaid retain source and block automatic printing',async()=>{
  for(const [type,content] of [['application/vnd.ant.react','export default function App(){return <div>REACT_SOURCE</div>}'],['application/vnd.ant.mermaid','graph TD; A-->B']]) {
    const state=await run([msg([artifact(content,type)])]);
    try {
      assert.equal(state.result.complete,false);assert.equal(state.result.printed,0);
      assert.equal(state.result.artifacts[0].sourceComplete,true);
      assert.match(await state.popup.locator('.cp-artifact-source').innerText(),type.includes('react')?/REACT_SOURCE/:/graph TD/);
      await state.popup.emulateMedia({media:'print'});
      assert.equal(await state.popup.locator('.cp-persistent-warning').first().isVisible(),true);
    } finally{await state.context.close()}
  }
});

test('source mode exports React without requiring rendering libraries',async()=>{
  const state=await run([msg([artifact('export default function App() { return <div>Source</div> }','application/vnd.ant.react')])],{options:{artifactMode:'source'}});
  try{assert.equal(state.result.complete,true);assert.equal(state.result.printed,1)}finally{await state.context.close()}
});

test('renders a React component with real locally served Babel and React runtimes',async()=>{
  const state=await run([msg([artifact('import React, {useEffect,useState} from "react"; export default function App(){const [value,setValue]=useState("loading");useEffect(()=>{setValue("REACT_RENDERED_MARKER")},[]);return <main><h1>{value}</h1></main>}','application/vnd.ant.react')])],
    {options:{artifactLibraries:true,artifactWait:15000,artifactSettle:250}});
  try{assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));assert.match(await state.popup.locator('.cp-artifact-view h1').innerText(),/REACT_RENDERED_MARKER/)}finally{await state.context.close()}
});

test('renders a Mermaid diagram with the real locally served Mermaid runtime',async()=>{
  const state=await run([msg([artifact('flowchart TD\n  Start --> End','application/vnd.ant.mermaid')])],
    {options:{artifactLibraries:true,artifactWait:15000}});
  try{assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));assert.equal(await state.popup.locator('.cp-artifact-view svg').count(),1);assert.match(await state.popup.locator('.cp-artifact-view svg').textContent(),/Start/)}finally{await state.context.close()}
});

test('the preview cap reports omitted artifact views as incomplete',async()=>{
  const state=await run([msg([artifact('# One','text/markdown','one'),artifact('# Two','text/markdown','two')])],{options:{maxArtifactPreviews:1}});
  try{assert.equal(state.result.complete,false);assert.equal(state.result.printed,0);assert.equal(state.result.artifacts.length,2)}finally{await state.context.close()}
});

test('failed or pending conversation images block a complete automatic export',async()=>{
  const message=msg([{type:'image',file_uuid:'file'}]);message.files=[{file_uuid:'file',file_name:'broken.png',preview_url:'/broken.png'}];
  const state=await run([message]);
  try{assert.equal(state.result.resourcesComplete,false);assert.equal(state.result.failedImages+state.result.pendingImages,1);assert.equal(state.result.printed,0)}finally{await state.context.close()}
});

test('a failed DOM image is reported separately from a pending image',async()=>{
  const state=await run([],{html:row('<p>CHAT_BODY</p><img src="data:image/png;base64,broken">'),options:{dataSource:'dom'}});
  try{assert.equal(state.result.failedImages,1);assert.equal(state.result.resourcesComplete,false);assert.equal(state.result.printed,0)}finally{await state.context.close()}
});

test('artifact bootstrap preserves a valid nonce under an inherited CSP',async()=>{
  const state=await run([msg([artifact('<html><body><p id="nonce-content">loading</p><script>document.getElementById("nonce-content").textContent="NONCE_ARTIFACT_MARKER"</script></body></html>')])],{
    html:'<script nonce="fixtureNonce">window.fixture=true</script>',
    csp:"default-src 'self'; script-src 'nonce-fixtureNonce' 'strict-dynamic' 'unsafe-eval'; style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; connect-src 'self'"
  });
  try{assert.equal(state.result.complete,true,JSON.stringify(state.result.artifacts));assert.match(await state.popup.locator('#nonce-content').innerText(),/NONCE_ARTIFACT_MARKER/)}finally{await state.context.close()}
});

test('an inaccessible panel and unavailable API cannot masquerade as a complete export',async()=>{
  const state=await run([msg([{type:'text',text:'CHAT_BODY'}])],{apiStatus:503,
    html:row('<p>CHAT_BODY</p>')+'<aside data-testid="artifacts-panel"><iframe sandbox srcdoc="&lt;p&gt;HIDDEN_ARTIFACT&lt;/p&gt;"></iframe></aside>',
    options:{dataSource:'auto'}});
  try{assert.equal(state.result.messagesComplete,true);assert.equal(state.result.artifactsComplete,false);assert.equal(state.result.printed,0)}finally{await state.context.close()}
});

test('DOM-only capture includes a readable side-panel artifact as a static snapshot',async()=>{
  const state=await run([msg([{type:'text',text:'CHAT_BODY'}])],{
    html:row('<p>CHAT_BODY</p>')+'<aside data-testid="artifacts-panel"><iframe srcdoc="&lt;h1&gt;SIDE_PANEL_CONTENT&lt;/h1&gt;"></iframe></aside>',options:{dataSource:'dom'}});
  try{assert.equal(state.result.complete,true,JSON.stringify(state.result));assert.match(await state.popup.locator('.cp-artifact-document h1').innerText(),/SIDE_PANEL_CONTENT/);assert.equal(state.result.artifactCoverage,'visible-dom')}finally{await state.context.close()}
});

test('readable embedded frames are flattened at their full content height',async()=>{
  const state=await run([msg([{type:'text',text:'CHAT_BODY'}])],{
    html:row('<p>CHAT_BODY</p><iframe style="height:50px" srcdoc="&lt;p&gt;FIRST&lt;/p&gt;&lt;div style=height:1600px&gt;&lt;/div&gt;&lt;p&gt;LAST_EMBEDDED_MARKER&lt;/p&gt;"></iframe>'),options:{dataSource:'dom'}});
  try {
    assert.equal(state.result.complete,true,JSON.stringify(state.result));
    assert.equal(await state.popup.locator('iframe').count(),0);
    const pdf=await state.popup.pdf({preferCSSPageSize:true});
    const text=spawnSync('pdftotext',['-','-'],{input:pdf});assert.equal(text.status,0,text.stderr?.toString());
    assert.match(text.stdout.toString(),/LAST_EMBEDDED_MARKER/);
  }finally{await state.context.close()}
});

test('cancel remains available during isolated artifact rendering',async()=>{
  const state=await run([msg([artifact('<html><body><img src="https://blocked.example/image.png"></body></html>')])],{
    setup:()=>{setTimeout(()=>window.cancelClaudePDF?.(),100)},options:{artifactWait:2000}});
  try{assert.equal(state.result.canceled,true)}finally{await state.context.close()}
});
