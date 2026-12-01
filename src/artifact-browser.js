  async function readConversation(cfg, signal) {
    if (cfg.dataSource === 'dom') return {data:null, model:null, error:''};
    const match = location.hostname === 'claude.ai' && location.pathname.match(/^\/(chat|share)\/([\w-]+)(?:\/|$)/);
    if (!match) return {data:null, model:null, error:'The conversation API is available only on a Claude chat or share page.'};
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, {once:true});
    const timer = setTimeout(abort, cfg.apiTimeout);
    const get = async path => {
      const response = await fetch(path, {credentials:'same-origin', headers:{accept:'application/json'}, signal:controller.signal});
      if (!response.ok) { const error = Error(`Conversation API returned HTTP ${response.status}.`); error.status=response.status; throw error; }
      return response.json();
    };
    try {
      let payload;
      if (match[1] === 'share') {
        payload = await get(`/api/chat_snapshots/${encodeURIComponent(match[2])}?rendering_mode=messages&render_all_tools=true`);
      } else {
        let preferred = '';
        try { preferred = decodeURIComponent(document.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('lastActiveOrg='))?.slice(14) || ''); } catch (_) {}
        const orgs = preferred ? [preferred] : [];
        const attempt = async org => {
          try { return await get(`/api/organizations/${encodeURIComponent(org)}/chat_conversations/${encodeURIComponent(match[2])}?tree=True&rendering_mode=messages&render_all_tools=true`); }
          catch (error) { if (error.status === 403 || error.status === 404) return null; throw error; }
        };
        if (preferred) payload = await attempt(preferred);
        if (!payload) {
          const list = await get('/api/organizations');
          if (!Array.isArray(list)) throw Error('Unrecognized organization response.');
          for (const org of list) if (typeof org?.uuid === 'string' && !orgs.includes(org.uuid)) orgs.push(org.uuid);
          for (const org of orgs.filter(id=>id!==preferred)) { payload=await attempt(org); if (payload) break; }
        }
      }
      const data = Core.conversation(payload);
      if (!data) throw Error('The API response does not contain a supported conversation.');
      return {data, model:Core.reconstruct(data), error:''};
    } catch (error) {
      if (signal.aborted) throw Error('Export canceled.');
      return {data:null, model:null, error:controller.signal.aborted ? 'Conversation API timed out.' : error.message};
    } finally {
      clearTimeout(timer); signal.removeEventListener('abort', abort);
    }
  }

  function sanitizeSnapshot(html, doc) {
    const template = doc.createElement('template');
    template.innerHTML = html;
    template.content.querySelectorAll('form').forEach(el=>el.replaceWith(...el.childNodes));
    template.content.querySelectorAll('script,noscript,iframe,object,embed,base,meta,link').forEach(el=>el.remove());
    template.content.querySelectorAll('*').forEach(el => {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || ['srcdoc','autofocus','formaction','action','ping'].includes(name)) { el.removeAttribute(attr.name); continue; }
        if (['href','src','xlink:href','poster'].includes(name)) {
          try {
            const url = new URL(attr.value,location.href);
            const allowed = ['https:','http:','blob:'].includes(url.protocol) ||
              (name === 'href' && url.protocol === 'mailto:') || attr.value.startsWith('#') ||
              (name === 'src' && /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml);/i.test(attr.value));
            if (!allowed) el.removeAttribute(attr.name);
          } catch (_) { el.removeAttribute(attr.name); }
        }
      }
      if (el.localName === 'a') { el.setAttribute('rel','noopener noreferrer'); el.setAttribute('target','_blank'); }
      if (el.localName === 'input') { el.disabled=true; }
    });
    return template.content;
  }

  function appendMarkdown(target, text) {
    target.append(sanitizeSnapshot(Markdown.render(text), target.ownerDocument));
  }

  function messageId(row) {
    for (const el of [row,...row.querySelectorAll('[data-message-uuid],[data-message-id]')]) {
      const id = el.getAttribute('data-message-uuid') || el.getAttribute('data-message-id');
      if (id) return id;
    }
    return '';
  }

  function mergeConversation(originals,api,cfg,doc,total) {
    if(!api.model?.branchComplete) return {verified:false,reason:api.model?.branchReason || api.error};
    const entries=[...originals.values()].sort((a,b)=>(a.idx ?? Infinity)-(b.idx ?? Infinity));
    const lastId=entries.at(-1)?.messageId;
    if(lastId && total>0 && entries.length===total && entries.every((entry,i)=>entry.idx===i) &&
      (api.data.chat_messages || []).some(message=>Core.idOf(message)===lastId)) {
      api.model=Core.reconstruct({...api.data,current_leaf_message_uuid:lastId});
    }
    if(!api.model.branchComplete) return {verified:false,reason:api.model.branchReason};
    const normalize=text=>String(text || '').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
    const byId=new Map(entries.filter(entry=>entry.messageId).map(entry=>[entry.messageId,entry]));
    const merged=[];
    for(let i=0;i<api.model.messages.length;i++) {
      const message=api.model.messages[i], id=Core.idOf(message);
      const role=/^(human|user)$/.test(message.sender || message.role)?'user':'assistant';
      const found=cfg.dataSource==='api'?null:byId.get(id) || originals.get(`i:${i}`);
      const raw=(Array.isArray(message.content)?message.content:[]).filter(block=>block.type==='text')
        .map(block=>block.text || '').join('\n') || message.text || '';
      const plain=role==='user' ? raw : Core.stripLegacy(raw);
      const expected=normalize(plain), actual=normalize(found?.node.textContent);
      if(found && (found.kind!==role || (found.messageId && found.messageId!==id) || (!byId.has(id) && expected && actual &&
        !actual.includes(expected.slice(0,120)) && !expected.includes(actual.slice(0,120))))) {
        return {verified:false,reason:'The saved conversation branch does not match the visible messages. DOM content was retained.'};
      }
      const source=found?.expansion.complete ? found : {...apiMessage(message,doc,api.model,cfg.captureArtifacts),
        expansion:{complete:true,remaining:0},embedded:{attempted:0,frozen:0,unavailable:0}};
      merged.push({...source,idx:i,messageId:id});
    }
    if(!merged.length) return {verified:false,reason:'The conversation API returned no messages.'};
    originals.clear();merged.forEach(entry=>originals.set(`i:${entry.idx}`,entry));
    return {verified:true,reason:''};
  }

  function apiMessage(message, doc, model, captureArtifacts) {
    const body = doc.createElement('div'), role = /^(human|user)$/.test(message.sender || message.role) ? 'user' : 'assistant';
    body.className='cp-api-message';
    const blocks=Array.isArray(message.content) ? message.content : [{type:'text',text:message.text || ''}];
    const pre = (label,value) => {
      const section=doc.createElement('section'), title=doc.createElement('strong'), code=doc.createElement('pre');
      title.textContent=label; code.textContent=typeof value==='string' ? value : JSON.stringify(value,null,2);
      if(label.startsWith('Image reference')) section.setAttribute('data-cp-missing-image','');
      section.append(title,code); body.append(section);
    };
    for (const block of blocks) {
      if (!Core.record(block)) continue;
      if (block.type==='text') {
        const text=role==='user' ? Core.string(block.text) : Core.stripLegacy(block.text);
        if (!text) continue;
        if (role==='user') { const p=doc.createElement('div'); p.style.whiteSpace='pre-wrap'; p.textContent=text; body.append(p); }
        else appendMarkdown(body,text);
      } else if (block.type==='thinking') {
        const text=block.thinking || block.text || (block.summaries || []).map(x=>x.summary || '').join('\n\n');
        if (text) pre(block.thinking || block.text ? 'Thinking' : 'Thinking (summary)',text);
      } else if (Core.isToolUse(block) && (Core.isArtifactTool(block.name) ||
        (Core.isVisualizationTool(block.name) && model.byMessage.has(Core.idOf(message))))) {
        const p=doc.createElement('p'); p.className='cp-artifact-reference';
        p.textContent=captureArtifacts ? `Artifact: ${Core.inputOf(block)?.title || Core.inputOf(block)?.id || 'source in the artifacts appendix'}` : '[Artifact omitted by export options]';
        body.append(p);
      } else if (block.type==='image') {
        const file=(message.files || []).find(x=>x.file_uuid===block.file_uuid);
        const url=file?.preview_asset?.url || file?.preview_url || block.source?.url;
        if (url) {
          try {
            const absolute=new URL(url,location.origin);
            if (absolute.origin!==location.origin) throw Error('untrusted image origin');
            const image=doc.createElement('img'); image.src=absolute.href; image.alt=file?.file_name || 'Conversation image'; body.append(image);
          } catch (_) { pre('Image reference (not recovered)',block); }
        } else { pre('Image reference (not recovered)',block); body.lastElementChild.setAttribute('data-cp-missing-image',''); }
      } else pre(Core.isToolUse(block) ? `Tool: ${block.name || 'unknown'}` : Core.isToolResult(block) ? 'Tool result' : `Content: ${block.type || 'unknown'}`,block);
    }
    for (const file of [...(message.attachments || []),...(message.files || [])]) {
      if (file.extracted_content || file.extracted_text) pre(file.file_name || 'Attachment',file.extracted_content || file.extracted_text);
      else if (file.file_name) { const p=doc.createElement('p'); p.textContent=`File: ${file.file_name}`; body.append(p); }
    }
    if (!body.childNodes.length && model.byMessage.has(Core.idOf(message))) {
      const p=doc.createElement('p'); p.textContent='Artifact source is included in the artifacts appendix.'; body.append(p);
    }
    return {kind:role,node:body};
  }

  // This function is also serialized into the isolated artifact renderer. It
  // reads rendered state only. All scripts and handlers are removed again by
  // the parent before a snapshot can become part of the printable document.
  function snapshotDocument(doc, rootOverride) {
    const root=rootOverride || doc.body || doc.documentElement, errors=[], view=doc.defaultView;
    const copy=root.cloneNode(true), originals=[root,...root.querySelectorAll('*')], clones=[copy,...copy.querySelectorAll('*')];
    const properties=['display','box-sizing','position','top','right','bottom','left','float','clear',
      'width','height','min-width','min-height','max-width','max-height','margin','padding','border','border-radius',
      'background','background-color','background-image','background-size','background-position','background-repeat',
      'color','opacity','font','font-family','font-size','font-weight','font-style','line-height','letter-spacing',
      'text-align','text-decoration','text-transform','white-space','word-break','overflow-wrap','vertical-align',
      'flex','flex-direction','flex-wrap','align-items','align-content','justify-content','gap','order',
      'grid-template-columns','grid-template-rows','grid-column','grid-row','border-collapse','border-spacing',
      'fill','stroke','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin','marker-start','marker-mid','marker-end','text-anchor','dominant-baseline',
      'transform','transform-origin','box-shadow','list-style','object-fit','aspect-ratio'];
    for (let i=0;i<originals.length;i++) {
      const source=originals[i], target=clones[i];
      if (!target || !source.isConnected) continue;
      const style=view.getComputedStyle(source);
      for (const property of properties) target.style?.setProperty(property,style.getPropertyValue(property));
      if (target.style && /^(fixed|sticky)$/.test(style.position)) { target.style.position='static'; target.style.top='auto'; target.style.left='auto'; }
      if (target.style && /^(auto|scroll|hidden|clip)$/.test(style.overflowY) && source.scrollHeight>source.clientHeight+2) {
        target.style.height='auto'; target.style.maxHeight='none'; target.style.overflow='visible';
      }
      if (source.localName==='canvas') {
        try {
          const image=doc.createElement('img'); image.src=source.toDataURL('image/png'); image.width=source.width; image.height=source.height;
          image.style.cssText=target.style.cssText; image.alt=source.getAttribute('aria-label') || 'Artifact graphic'; target.replaceWith(image);
        } catch (_) { errors.push('An artifact canvas could not be frozen.'); }
      } else if (source.localName==='img') {
        target.src=source.currentSrc || source.src; target.removeAttribute('srcset'); target.removeAttribute('sizes');
        if (!source.complete || !source.naturalWidth) errors.push('An artifact image did not load.');
      } else if (source.matches('input,textarea,select')) {
        if (source.localName==='input') { target.setAttribute('value',source.value); target.toggleAttribute('checked',source.checked); }
        else if (source.localName==='textarea') target.textContent=source.value;
        else [...target.options].forEach((option,n)=>option.toggleAttribute('selected',source.options[n]?.selected));
      } else if (source.localName==='iframe') errors.push('A nested artifact frame could not be flattened.');
      if (source.shadowRoot) errors.push('An artifact contains a shadow root that needs a dedicated renderer.');
    }
    copy.querySelectorAll('script,style,noscript,iframe,object,embed,base,meta,link').forEach(el=>el.remove());
    copy.querySelectorAll('*').forEach(el=>{ for (const attr of [...el.attributes]) if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name); });
    copy.style.width='100%'; copy.style.height='auto'; copy.style.maxHeight='none'; copy.style.margin='0'; copy.style.overflow='visible';
    let background='rgba(0, 0, 0, 0)';
    for(let ancestor=root;ancestor;ancestor=ancestor.parentElement) {
      background=view.getComputedStyle(ancestor).backgroundColor;
      if(background!=='transparent' && !/^rgba\([^)]*,\s*0\)$/.test(background)) break;
    }
    if(background==='transparent' || /^rgba\([^)]*,\s*0\)$/.test(background)) background='#ffffff';
    copy.style.backgroundColor=background;
    const wrapper=doc.createElement('div'); wrapper.style.cssText=copy.style.cssText;
    while(copy.firstChild) wrapper.append(copy.firstChild);
    return {html:wrapper.outerHTML, errors, text:root.textContent || ''};
  }

  // Executed exclusively in a sandbox with an opaque origin; it cannot read
  // the conversation, cookies, parent DOM, or extension APIs.
  async function artifactSandbox(config, takeSnapshot) {
    const send=payload=>parent.postMessage({type:'claude-pdf-artifact',token:config.token,...payload},'*');
    const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const errors=window.__claudePdfEarlyErrors || [];
    if(config.scriptsOmitted) errors.push('Artifact scripts were disabled; the rendered view may be incomplete.');
    addEventListener('error',event=>errors.push(event.message || 'An artifact resource failed.'),true);
    addEventListener('unhandledrejection',event=>errors.push(String(event.reason?.message || event.reason || 'Artifact promise rejected.')));
    const script=url=>new Promise((resolve,reject)=>{const el=document.createElement('script');if(config.nonce)el.nonce=config.nonce;el.src=url;el.onload=resolve;el.onerror=()=>reject(Error('Could not load an artifact rendering library.'));document.head.append(el);});
    try {
      if (config.kind==='mermaid') {
        if (!config.libraries) throw Error('Mermaid rendering libraries are disabled.');
        const {default:mermaid}=await import('https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs');
        mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:config.light?'default':'dark'});
        const {svg}=await mermaid.render('claudePdfDiagram',config.source);
        document.body.innerHTML=svg;
      } else if (config.kind==='react') {
        if (!config.libraries || !config.scripts) throw Error('React rendering libraries or scripts are disabled.');
        await script('https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.9/babel.min.js');
        const reactNamespace=await import('https://esm.sh/react@18.3.1');
        const React=reactNamespace.default || reactNamespace;
        const ReactDOM=await import('https://esm.sh/react-dom@18.3.1/client?external=react');
        const modules={'react':{...React,...reactNamespace,default:React,__esModule:true},'react-dom/client':ReactDOM};
        const urls={'lucide-react':'https://esm.sh/lucide-react@0.468.0?external=react',
          'recharts':'https://esm.sh/recharts@2.15.0?external=react,react-dom',
          'd3':'https://esm.sh/d3@7.9.0', 'lodash':'https://esm.sh/lodash@4.17.21'};
        const code=Babel.transform(config.source,{filename:'artifact.tsx',presets:[['typescript',{isTSX:true,allExtensions:true}],['react',{runtime:'classic'}]],plugins:['transform-modules-commonjs']}).code;
        for (const match of code.matchAll(/require\(["']([^"']+)["']\)/g)) {
          if (modules[match[1]]) continue;
          if (!urls[match[1]]) throw Error(`Unsupported React import: ${match[1]}. The source is preserved.`);
          modules[match[1]]=await import(urls[match[1]]);
        }
        const module={exports:{}};
        const Component=new Function('require','module','exports','React',code+'\nreturn module.exports.default || (typeof App !== "undefined" ? App : null);')(
          name=>{if(!modules[name])throw Error('Unsupported React import: '+name);return modules[name]},module,module.exports,React);
        if (!Component) throw Error('The React artifact has no default component or App component.');
        if(/className\s*[=:]/.test(config.source)) await script('https://cdn.tailwindcss.com/3.4.17');
        const root=document.createElement('div'); document.body.append(root);
        ReactDOM.createRoot(root).render(React.createElement(Component));
      }
      // DOMContentLoaded does not wait for scripts, fonts, images or hydration.
      if (document.readyState!=='complete') await new Promise(resolve=>addEventListener('load',resolve,{once:true}));
      let changed=Date.now();
      const observer=new MutationObserver(()=>{changed=Date.now()});
      observer.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
      const deadline=Date.now()+config.wait;
      do {
        await pause(75);
        const images=[...document.images].every(image=>image.complete);
        const fonts=!document.fonts || document.fonts.status==='loaded';
        if(images && fonts && Date.now()-changed>=config.settle) break;
      } while(Date.now()<deadline);
      observer.disconnect();
      if(Date.now()>=deadline) errors.push('The artifact did not reach a stable, loaded state before the timeout.');
      const snapshot=takeSnapshot(document);
      send({ok:true,html:snapshot.html,errors:[...errors,...snapshot.errors]});
    } catch(error) {send({ok:false,error:error.message || String(error),errors});}
  }

  function shadowSnapshot(target,html) {
    const root=target.attachShadow({mode:'open'});
    const style=target.ownerDocument.createElement('style');
    style.textContent=':host{display:block;max-width:100%;overflow:visible} *{box-sizing:border-box} img,svg{max-width:100%;height:auto} pre{white-space:pre-wrap;overflow-wrap:anywhere} @media print{*{animation:none!important;transition:none!important} p,li{orphans:2;widows:2} h1,h2,h3{break-after:avoid} tr{break-inside:avoid}}';
    root.append(style,sanitizeSnapshot(html,target.ownerDocument));
    return root;
  }

  function sandboxHTML(artifact,cfg,token) {
    const nonce=[...document.querySelectorAll('script[nonce]')].map(script=>script.nonce).find(Boolean) || '';
    const config={token,source:artifact.content,kind:artifact.kind,libraries:cfg.artifactLibraries,
      scripts:cfg.artifactScripts,light:cfg.light,wait:cfg.artifactWait,settle:cfg.artifactSettle,nonce};
    const js=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
    const parsed=new DOMParser().parseFromString(artifact.kind==='html' ? artifact.content : '<!doctype html><html><head></head><body></body></html>','text/html');
    parsed.querySelectorAll('base,meta[http-equiv],iframe,object,embed').forEach(el=>el.remove());
    if(artifact.kind==='svg') parsed.body.innerHTML=artifact.content;
    config.scriptsOmitted=!cfg.artifactScripts && !!parsed.querySelector('script,[onclick],[onload]');
    if(!cfg.artifactScripts) {
      parsed.querySelectorAll('script').forEach(el=>el.remove());
      parsed.querySelectorAll('*').forEach(el=>{for(const attr of [...el.attributes])if(attr.name.startsWith('on'))el.removeAttribute(attr.name)});
    }
    const importmap=parsed.createElement('script'); importmap.type='importmap';
    importmap.textContent=js({imports:{react:'https://esm.sh/react@18.3.1','react-dom':'https://esm.sh/react-dom@18.3.1?external=react','react-dom/client':'https://esm.sh/react-dom@18.3.1/client?external=react'}});
    parsed.head.prepend(importmap);
    const base=parsed.createElement('base'); base.href=location.href; parsed.head.prepend(base);
    if(artifact.kind==='svg' || artifact.visualization) {
      const theme=parsed.createElement('style'), ink=cfg.light?'#202124':'#f2f1ed', background=cfg.light?'#ffffff':'#1e1e1e';
      // Zero specificity keeps explicit source styles authoritative. The MCP
      // visualization shell normally supplies these defaults; raw SVG does not.
      theme.textContent=`:where(:root){--t:${ink}} :where(html,body){color:${ink};background-color:${background}} :where(svg){color:var(--t)} :where(svg .ts){font-family:Arial,Helvetica,sans-serif;font-size:14px;fill:var(--t)} :where(svg .th){font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:600;fill:var(--t)}`;
      parsed.head.prepend(theme);
    }
    const policy=parsed.createElement('meta'); policy.httpEquiv='Content-Security-Policy';
    policy.content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'unsafe-inline' https:; img-src https: http: data: blob:; font-src https: data:; connect-src https:; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri https:";
    parsed.head.prepend(policy);
    const monitor=parsed.createElement('script');monitor.textContent="window.__claudePdfEarlyErrors=[];addEventListener('error',function(e){window.__claudePdfEarlyErrors.push(e.message||'An artifact resource failed.')},true);";
    policy.after(monitor);
    const style=parsed.createElement('style'); style.textContent='html,body{margin:0;min-height:0;height:auto;overflow:visible}body{font-family:Arial,sans-serif}'; parsed.head.append(style);
    const boot=parsed.createElement('script');
    boot.textContent=`(${artifactSandbox.toString()})(${js(config)},${snapshotDocument.toString()});`;
    parsed.body.append(boot);
    if(nonce) parsed.querySelectorAll('script,style').forEach(element=>element.setAttribute('nonce',nonce));
    return '<!doctype html>\n'+parsed.documentElement.outerHTML;
  }

  function renderSandbox(artifact,target,cfg,signal) {
    const doc=target.ownerDocument, view=doc.defaultView;
    return new Promise(resolve=>{
      const frame=doc.createElement('iframe');
      frame.setAttribute('sandbox','allow-scripts');
      frame.style.cssText=`position:fixed;left:-100000px;top:0;width:${Math.max(280,Math.round(target.getBoundingClientRect().width || 740))}px;height:900px;border:0`;
      const token=[...crypto.getRandomValues(new Uint32Array(4))].map(x=>x.toString(16)).join('-');
      let done=false;
      const finish=result=>{if(done)return;done=true;clearTimeout(timer);view.removeEventListener('message',receive);signal.removeEventListener('abort',abort);frame.remove();resolve(result)};
      const abort=()=>finish({ok:false,error:'Export canceled.',errors:[]});
      const receive=event=>{
        if(event.source!==frame.contentWindow || event.data?.type!=='claude-pdf-artifact' || event.data.token!==token) return;
        if(event.data.ok && typeof event.data.html==='string' && event.data.html.length<50000000) {
          try {shadowSnapshot(target,event.data.html);finish({ok:true,errors:Array.isArray(event.data.errors)?event.data.errors.map(String):[]});}
          catch(error){finish({ok:false,error:error.message,errors:[]})}
        } else finish({ok:false,error:typeof event.data.error==='string'?event.data.error:'The artifact renderer returned an invalid snapshot.',errors:[]});
      };
      view.addEventListener('message',receive);
      signal.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(()=>finish({ok:false,error:'Artifact rendering timed out.',errors:[]}),cfg.artifactWait);
      frame.srcdoc=sandboxHTML(artifact,cfg,token); doc.body.append(frame);
      if(signal.aborted) abort();
    });
  }

  function artifactSource(target,artifact) {
    const doc=target.ownerDocument, pre=doc.createElement('pre'), code=doc.createElement('code');
    pre.className='cp-artifact-source'; code.textContent=artifact.content; pre.append(code); target.append(pre);
    if(artifact.unappliedEdits?.length || artifact.unappliedEdit) {
      const edit=doc.createElement('pre');edit.textContent=JSON.stringify(artifact.unappliedEdits?.length ? artifact.unappliedEdits : artifact.unappliedEdit,null,2);target.append(edit);
    }
  }

  async function renderArtifacts(doc,main,model,cfg,signal,status) {
    const selected=cfg.artifactVersions==='all' ? model?.versions || [] : model?.latest || [];
    const results=[], appendix=doc.createElement('section'); appendix.className='cp-artifacts';
    if(selected.length) {const heading=doc.createElement('h1');heading.textContent='Artifacts';appendix.append(heading);main.append(appendix)}
    for(let i=0;i<selected.length;i++) {
      if(signal.aborted) break;
      const artifact=selected[i], section=doc.createElement('section');section.className='cp-artifact-document';
      const h=doc.createElement('h2');h.textContent=`${artifact.title} · v${artifact.version}`;
      section.append(h);appendix.append(section);
      const result={id:artifact.id,version:artifact.version,title:artifact.title,kind:artifact.kind,
        sourceComplete:!artifact.partial,rendered:false,complete:!artifact.partial,errors:artifact.partial?[artifact.reason]:[]};
      results.push(result);
      status(`Preparing artifact ${i+1}/${selected.length}: ${artifact.title}`);
      if(cfg.artifactMode!=='source' && i>=cfg.maxArtifactPreviews) {result.complete=false;result.errors.push('Artifact preview limit reached.');artifactSource(section,artifact);continue;}
      const target=doc.createElement('div');target.className='cp-artifact-view';section.append(target);
      if(cfg.artifactMode==='source' || artifact.partial) artifactSource(target,artifact);
      else if(artifact.kind==='markdown') {appendMarkdown(target,artifact.content);result.rendered=true;}
      else if(artifact.kind==='code') {artifactSource(target,artifact);result.rendered=true;}
      else {
        const render=await renderSandbox(artifact,target,cfg,signal);
        result.rendered=render.ok;result.errors.push(...(render.errors || []));
        if(!render.ok) {result.errors.push(render.error);artifactSource(target,artifact)}
        if(!render.ok || result.errors.length) result.complete=false;
      }
      if(cfg.artifactMode==='both' && result.rendered && !['code'].includes(artifact.kind)) artifactSource(section,artifact);
      if(result.errors.length) {
        const warning=doc.createElement('p');warning.className='cp-warning cp-persistent-warning';
        warning.textContent=result.errors.join(' ');section.prepend(warning);
      }
    }
    if(results.length!==selected.length) results.push({complete:false,errors:['Artifact rendering was interrupted.']});
    return results;
  }

  function visualizationFrameTitle(frame) {
    try {
      const url=new URL(frame.src,location.href);
      if (!/(^|\.)claudemcpcontent\.com$/i.test(url.hostname) || !/^\/mcp_apps\/?$/.test(url.pathname) ||
        !/^\s*visuali[sz]e\s*:/i.test(frame.title)) return null;
      return frame.title.replace(/^\s*visuali[sz]e\s*:\s*/i,'').trim();
    } catch (_) {return null;}
  }

  function flattenFrames(main,doc,model) {
    const problems=[];
    const visualizations=(model?.latest || []).filter(artifact=>artifact.visualization);
    const visualizationFrames=[...main.querySelectorAll('iframe[data-cp-visualization-title]')];
    const normalize=value=>String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
    for(const frame of main.querySelectorAll('iframe[data-cp-iframe]')) {
      const target=doc.createElement('div');target.className='cp-artifact-view';
      const isVisualization=frame.hasAttribute('data-cp-visualization-title');
      const index=frame.getAttribute('data-cp-message-index');
      const frameMessageId=frame.getAttribute('data-cp-message-id') ||
        (index!==null && /^\d+$/.test(index) ? Core.idOf(model?.messages?.[Number(index)] || {}) : '');
      const recoveredVisualization=isVisualization && visualizations.some(artifact=>
        normalize(artifact.title)===normalize(frame.getAttribute('data-cp-visualization-title')) ||
        (frameMessageId && artifact.messageId===frameMessageId) ||
        (visualizations.length===1 && visualizationFrames.length===1));
      if(frame.hasAttribute('data-cp-frozen')) {
        try {
          const parsed=new DOMParser().parseFromString(frame.srcdoc,'text/html');
          shadowSnapshot(target,parsed.body.innerHTML);frame.replaceWith(target);
          const issues=JSON.parse(frame.getAttribute('data-cp-errors') || '[]');problems.push(...issues);
        } catch(error) {problems.push(error.message);frame.replaceWith(doc.createTextNode('[Artifact could not be flattened]'))}
      } else if(recoveredVisualization || (!isVisualization && model?.latest.length && frame.getAttribute('data-cp-artifact-frame')==='true')) {
        target.textContent='Artifact source and preview are included in the artifacts appendix.';frame.replaceWith(target);
      } else {
        target.textContent='[Embedded artifact could not be recovered. Its contents are missing from this export.]';
        target.classList.add('cp-persistent-warning');frame.replaceWith(target);problems.push('An embedded artifact could not be recovered.');
      }
    }
    return problems;
  }

  function captureArtifactPanel(doc,main) {
    const problems=[];
    const candidates=[...document.querySelectorAll('[data-testid="artifacts-panel"],[data-testid="artifact-panel"],[data-testid="artifact-view"],[data-testid="artifact-preview"],[aria-label*="artifact" i]')];
    for(const frame of document.querySelectorAll('iframe[src*="claudeusercontent.com"]')) {
      if(!frame.closest(ROW)) candidates.push(frame.closest('aside,section,[role="region"]') || frame.parentElement);
    }
    const panels=[...new Set(candidates)].filter(el=>visible(el) && !el.closest(ROW))
      .filter(el=>!candidates.some(other=>other!==el && other.contains(el)));
    for(const panel of panels) {
      const section=doc.createElement('section');section.className='cp-artifact-document';
      const h=doc.createElement('h2');h.textContent='Artifact panel (visible snapshot)';section.append(h);
      const frames=panel.querySelectorAll('iframe');
      if(frames.length) for(const frame of frames) {
        try {
          if(!frame.contentDocument?.body) throw Error('The visible artifact panel is on another origin and no source was recovered.');
          const snapshot=snapshotDocument(frame.contentDocument), target=doc.createElement('div');shadowSnapshot(target,snapshot.html);section.append(target);problems.push(...snapshot.errors);
        } catch(error) {problems.push(error.message);const p=doc.createElement('p');p.textContent=error.message;section.append(p);}
      } else if(panel.textContent.trim()) {
        const snapshot=snapshotDocument(document,panel), content=doc.createElement('div');
        shadowSnapshot(content,snapshot.html);section.append(content);problems.push(...snapshot.errors);
      }
      main.append(section);
    }
    return problems;
  }

  function imageElements(root) {
    const result=[...root.querySelectorAll('img')];
    for(const element of root.querySelectorAll('*')) if(element.shadowRoot) result.push(...imageElements(element.shadowRoot));
    return result;
  }

  async function settleImages(main,cfg,signal) {
    const images=imageElements(main);
    await Promise.race([
      Promise.allSettled(images.map(image=>new Promise(resolve=>{
        image.loading='eager';
        if(image.complete) return resolve();
        const done=()=>{image.removeEventListener('load',done);image.removeEventListener('error',done);signal.removeEventListener('abort',done);resolve()};
        image.addEventListener('load',done,{once:true});image.addEventListener('error',done,{once:true});signal.addEventListener('abort',done,{once:true});
      }))),delay(cfg.imageWait)
    ]);
    return {failed:images.filter(image=>image.complete && !image.naturalWidth).length,
      pending:images.filter(image=>!image.complete).length};
  }

  function downloadArtifactArchive(out,model,report,title) {
    const artifacts=report.options.artifactVersions==='all' ? model?.versions || [] : model?.latest || [];
    const used=new Set(), entries=artifacts.map(artifact=>{
      let name=Core.filename(artifact), n=1;
      while(used.has(name.toLowerCase())) name=`${n++}-${Core.filename(artifact)}`;
      used.add(name.toLowerCase());return {name:`artifacts/${name}`,content:artifact.content};
    });
    entries.push({name:'manifest.json',content:JSON.stringify({schema:'claude2pdf-artifacts-v1',title,
      sourceUrl:location.href,artifacts,unhandledCommands:model?.unhandledCommands || [],report},null,2)});
    const blob=new Blob(Core.zip(entries),{type:'application/zip'}), url=URL.createObjectURL(blob);
    const link=out.document.createElement('a');link.href=url;link.download=(title.replace(/[\\/:*?"<>|]/g,'_').slice(0,100) || 'conversation')+'-artifacts.zip';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
