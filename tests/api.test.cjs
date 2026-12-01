'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Core=require('../src/artifact-core.cjs')();
const code=fs.readFileSync(path.join(__dirname,'../src/artifact-browser.js'),'utf8');
const chat={chat_messages:[{uuid:'message',sender:'assistant',content:[{type:'text',text:'hello'}]}]};
const success=value=>({ok:true,json:async()=>value});
const failure=status=>({ok:false,status});
function reader(fetch,{cookie='',pathname='/chat/test',hostname='claude.ai'}={}) {
  return vm.runInNewContext(code+';readConversation',{
    Core,location:{hostname,pathname},document:{cookie},fetch,AbortController,setTimeout,clearTimeout,URL
  });
}

test('uses the preferred organization without enumerating unrelated organizations',async()=>{
  const paths=[],read=reader(async(path,options)=>{paths.push(path);assert.equal(options.credentials,'same-origin');return success(chat)},{cookie:'lastActiveOrg=preferred'});
  const result=await read({dataSource:'api',apiTimeout:1000},new AbortController().signal);
  assert.equal(result.model.branchComplete,true);
  assert.deepEqual(paths,['/api/organizations/preferred/chat_conversations/test?tree=True&rendering_mode=messages&render_all_tools=true']);
});

test('tries other accessible organizations after a preferred-organization 403',async()=>{
  const paths=[],read=reader(async path=>{
    paths.push(path);
    if(path.includes('/preferred/')) return failure(403);
    if(path==='/api/organizations') return success([{uuid:'preferred'},{uuid:'other'}]);
    return success(chat);
  },{cookie:'lastActiveOrg=preferred'});
  const result=await read({dataSource:'auto',apiTimeout:1000},new AbortController().signal);
  assert.equal(result.error,'');assert.equal(paths.length,3);assert.match(paths[2],/\/other\//);
});

test('reads public shares through the snapshot endpoint',async()=>{
  const paths=[],read=reader(async path=>{paths.push(path);return success({chat_snapshot:chat})},{pathname:'/share/shared'});
  const result=await read({dataSource:'auto',apiTimeout:1000},new AbortController().signal);
  assert.equal(result.error,'');assert.deepEqual(paths,['/api/chat_snapshots/shared?rendering_mode=messages&render_all_tools=true']);
});

test('DOM-only mode performs no conversation requests',async()=>{
  let calls=0;const read=reader(async()=>{calls++;throw Error('unexpected fetch')});
  const result=await read({dataSource:'dom',apiTimeout:1000},new AbortController().signal);
  assert.equal(result.data,null);assert.equal(calls,0);
});

test('does not attempt authenticated requests from another origin',async()=>{
  let calls=0;const read=reader(async()=>{calls++},{hostname:'unrelated.example'});
  const result=await read({dataSource:'auto',apiTimeout:1000},new AbortController().signal);
  assert.equal(result.model,null);assert.equal(calls,0);
});

test('an unavailable API returns an explicit DOM fallback reason',async()=>{
  const read=reader(async()=>failure(503));
  const result=await read({dataSource:'auto',apiTimeout:1000},new AbortController().signal);
  assert.equal(result.model,null);assert.match(result.error,/503/);
});

test('total API timeout aborts an outstanding request',async()=>{
  let aborted=false;
  const read=reader((_path,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'))})));
  const result=await read({dataSource:'auto',apiTimeout:15},new AbortController().signal);
  assert.equal(aborted,true);assert.match(result.error,/timed out/);
});

test('user cancellation propagates instead of masquerading as an API failure',async()=>{
  const controller=new AbortController();
  const read=reader((_path,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted')))));
  const result=read({dataSource:'auto',apiTimeout:1000},controller.signal);controller.abort();
  await assert.rejects(result,/Export canceled/);
});
