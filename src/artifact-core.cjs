'use strict';

// Pure conversation and artifact reconstruction. Inlined into the console script
// by scripts/build.cjs; also exercised directly without a browser or account.
module.exports = function createArtifactCore() {
  const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const string = x => typeof x === 'string' ? x : '';
  const idOf = m => string(m.uuid || m.id);
  const parentOf = m => m.parent_message_uuid ?? m.parent_uuid ?? m.parent_id ?? null;
  const escape = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function conversation(payload) {
    const queue = [payload], seen = new Set();
    while (queue.length && seen.size < 100) {
      const value = queue.shift();
      if (!record(value) || seen.has(value)) continue;
      seen.add(value);
      if (Array.isArray(value.chat_messages)) return value;
      if (Array.isArray(value.messages) && value.messages.some(m => record(m) && (m.sender || m.role))) {
        return {...value, chat_messages:value.messages};
      }
      for (const key of ['snapshot','chat_snapshot','conversation','data','result']) {
        if (record(value[key])) queue.push(value[key]);
      }
    }
    return null;
  }

  function selectBranch(chat) {
    const messages = (chat?.chat_messages || []).filter(record);
    const byId = new Map(messages.map(m => [idOf(m), m]).filter(([id]) => id));
    let leaf = string(chat?.current_leaf_message_uuid || chat?.leaf_message_uuid);
    const hasParents = messages.some(m => parentOf(m));
    if (leaf && !hasParents && messages.length > 1) return {messages:[], complete:false,
      reason:'The API supplied a branch leaf without the parent links needed to verify its history.'};
    if (!leaf && hasParents) {
      const parents = new Set(messages.map(parentOf).filter(Boolean));
      const leaves = messages.filter(m => !parents.has(idOf(m)));
      if (leaves.length !== 1) return {messages:[], complete:false, reason:'The active conversation branch is ambiguous.'};
      leaf = idOf(leaves[0]);
    }
    if (!leaf) {
      return {messages:messages.map((m, i) => ({m, i})).sort((a,b) =>
        (Number.isFinite(a.m.index) ? a.m.index : a.i) - (Number.isFinite(b.m.index) ? b.m.index : b.i))
        .map(x => x.m), complete:true, reason:''};
    }
    const selected = [], seen = new Set();
    while (leaf) {
      if (seen.has(leaf) || !byId.has(leaf)) return {messages:selected.reverse(), complete:false,
        reason:'The conversation branch has a missing parent or a cycle.'};
      seen.add(leaf);
      const message = byId.get(leaf);
      selected.push(message);
      leaf = parentOf(message);
    }
    return {messages:selected.reverse(), complete:true, reason:''};
  }

  function kind(type, language = '') {
    const value = string(type).toLowerCase(), lang = string(language).toLowerCase();
    if (/react/.test(value) || /^(jsx|tsx)$/.test(lang)) return 'react';
    if (/mermaid/.test(value) || lang === 'mermaid') return 'mermaid';
    if (/svg/.test(value) || lang === 'svg') return 'svg';
    if (/html/.test(value) || lang === 'html') return 'html';
    if (/markdown/.test(value) || /^(md|markdown)$/.test(lang)) return 'markdown';
    return 'code';
  }

  const isArtifactTool = name => /(?:^|[.:])artifacts?(?:$|[.:])/i.test(string(name));
  const isWidgetTool = name => /(?:^|[.:/_-])show_widget$/i.test(string(name));
  const isVisualizationTool = name => /(?:^|[.:/_-])visuali[sz]e$/i.test(string(name)) || isWidgetTool(name);
  const isToolUse = block => ['tool_use','mcp_tool_use','server_tool_use'].includes(block?.type);
  const isToolResult = block => ['tool_result','mcp_tool_result'].includes(block?.type);
  function inputOf(block) {
    const raw = block.input ?? block.arguments;
    if (record(raw)) return raw;
    if (typeof raw === 'string') {
      try { const value = JSON.parse(raw); if (record(value)) return value; } catch (_) {}
    }
    return null;
  }

  function visualizationSource(value) {
    const queue = [value], seen = new Set();
    for (let visited=0; queue.length && visited<100; visited++) {
      const item = queue.shift();
      if (typeof item === 'string') {
        const fenced = /^\s*(`{3,}|~{3,})(?:svg|html|xml)?\s*\n([\s\S]*?)\n\1\s*$/i.exec(item);
        const content = fenced ? fenced[2] : item;
        const start = content.trim().replace(/^<\?xml[^>]*>\s*/i,'').replace(/^(?:<!--[\s\S]*?-->\s*)+/,'');
        if (/^<svg(?:\s|>)/i.test(start) && /(?:<\/svg>|\/>)\s*$/i.test(start)) return {content,type:'image/svg+xml'};
        if (/^<(?:!doctype\s+html|html|head|body|div|section|main|style|script|canvas|button|form|label|article)(?:\s|>)/i.test(start)) return {content,type:'text/html'};
        if (/^[\[{]/.test(start)) {
          try {const parsed=JSON.parse(content);if(record(parsed) || Array.isArray(parsed))queue.push(parsed);} catch (_) {}
        }
      } else if (Array.isArray(item)) queue.push(...item.slice(0,100));
      else if (record(item) && !seen.has(item)) {
        seen.add(item);
        for (const key of ['svg','svg_code','html_code','html','widget_code','code','source','content','structuredContent','structured_content','resource','result','output','data','text']) {
          if (item[key] !== undefined) queue.push(item[key]);
        }
      }
    }
    return null;
  }
  function legacy(text) {
    const source = string(text), commands = [], expression = /<antArtifact\b([^>]*)>([\s\S]*?)<\/antArtifact>/gi;
    let cursor = 0, fence = null;
    for (const match of source.matchAll(expression)) {
      for (const line of source.slice(cursor,match.index).split('\n')) {
        const marker = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (!marker) continue;
        if (!fence) fence = {character:marker[1][0],length:marker[1].length};
        else if (marker[1][0]===fence.character && marker[1].length>=fence.length && !marker[2].trim()) fence=null;
      }
      if (fence) { cursor=match.index; continue; }
      const attrs = {};
      for (const attr of match[1].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)) attrs[attr[1]] = attr[3];
      commands.push({command:'create', id:attrs.identifier || attrs.id, title:attrs.title,
        type:attrs.type, language:attrs.language, content:match[2], _start:match.index, _end:match.index+match[0].length});
      cursor=match.index+match[0].length;
    }
    return commands;
  }

  function stripLegacy(text) {
    let result=string(text);
    for(const match of legacy(text).reverse()) result=result.slice(0,match._start)+result.slice(match._end);
    return result;
  }

  function reconstruct(chat) {
    const branch = selectBranch(chat), states = new Map(), versions = [], problems = [], unhandledCommands = [];
    const byMessage = new Map(), visualizationCalls = [], callsById = new Map();
    function apply(input, messageId, index) {
      const id = string(input.id || input.identifier) || `artifact-${messageId}-${index}`;
      const previous = states.get(id);
      const command = string(input.command) || (typeof input.content === 'string' ? 'create' : '');
      const next = {id, title:string(input.title) || previous?.title || 'Artifact',
        type:string(input.type) || previous?.type || 'text/plain',
        language:string(input.language) || previous?.language || '',
        content:previous?.content || '', version:(previous?.version || 0) + 1,
        messageId, partial:previous?.partial || false, reason:previous?.reason || '',
        unappliedEdits:[...(previous?.unappliedEdits || [])], visualization:input.visualization === true || previous?.visualization === true,
        widget:input.widget === true || previous?.widget === true};
      if (command === 'create' || command === 'rewrite') {
        if (typeof input.content !== 'string') {
          next.partial = true; next.reason = 'The artifact source is missing.';
        } else {
          next.content = input.content; next.partial = false; next.reason = ''; next.unappliedEdits = [];
        }
      } else if (command === 'update') {
        const old = input.old_str, replacement = input.new_str;
        const at = typeof old === 'string' && old.length ? next.content.indexOf(old) : -1;
        const ambiguous = at !== -1 && next.content.indexOf(old, at + old.length) !== -1;
        if (!previous || typeof replacement !== 'string' || at === -1 || (ambiguous && input.replace_all !== true)) {
          next.partial = true;
          next.reason = 'An artifact edit could not be applied unambiguously; the previous source and edit were preserved.';
          next.unappliedEdit = {...input};
          next.unappliedEdits.push({...input});
        } else {
          next.content = input.replace_all === true ? next.content.split(old).join(replacement)
            : next.content.slice(0, at) + replacement + next.content.slice(at + old.length);
        }
      } else {
        problems.push(`Unsupported artifact command: ${command || 'unknown'}.`);
        unhandledCommands.push({messageId,input:{...input}});
        return;
      }
      next.kind = kind(next.type, next.language);
      states.set(id, next); versions.push(next);
      if (!byMessage.has(messageId)) byMessage.set(messageId, []);
      byMessage.get(messageId).push(next);
    }
    function recoverVisualization(call, value) {
      const source = visualizationSource(value);
      if (!source) return false;
      apply({command:'create',id:call.input?.id || call.input?.identifier || `visualization-${call.messageId}-${call.index}`,
        title:call.input?.title || call.input?.name || 'Visualization',type:source.type,content:source.content,
        visualization:true,widget:isWidgetTool(call.block.name)},call.messageId,call.index);
      call.recovered = true;
      return true;
    }
    branch.messages.forEach((message, mi) => {
      const messageId = idOf(message) || `message-${mi}`;
      const blocks = Array.isArray(message.content) ? message.content : [{type:'text', text:message.text}];
      const toolIds = new Set(blocks.filter(b => isToolUse(b) && isArtifactTool(b.name))
        .map(b => inputOf(b)?.id || inputOf(b)?.identifier).filter(Boolean));
      blocks.forEach((block, bi) => {
        if (!record(block)) return;
        if (isToolUse(block) && isArtifactTool(block.name)) {
          const input = inputOf(block);
          if (input) apply(input, messageId, bi);
          else { problems.push('An artifact tool call has unreadable input.'); unhandledCommands.push({messageId,block}); }
        } else if (isToolUse(block) && isVisualizationTool(block.name)) {
          const call = {messageId,index:bi,input:inputOf(block),block,recovered:false};
          visualizationCalls.push(call);
          const toolId = string(block.id || block.uuid);
          if (toolId) callsById.set(toolId,call);
          recoverVisualization(call,call.input);
        } else if (isToolResult(block)) {
          const call = callsById.get(block.tool_use_id || block.tool_call_id);
          if (call && !call.recovered) recoverVisualization(call,block);
        } else if (block.type === 'text' && !/^(human|user)$/.test(message.sender || message.role)) {
          legacy(block.text).forEach((input, li) => {
            if (!toolIds.has(input.id)) apply(input, messageId, `${bi}-${li}`);
          });
        }
      });
    });
    for (const call of visualizationCalls) if (!call.recovered) {
      problems.push('A visualization tool call did not provide a recoverable SVG or HTML source.');
      unhandledCommands.push({messageId:call.messageId,block:call.block});
    }
    return {messages:branch.messages, branchComplete:branch.complete, branchReason:branch.reason,
      latest:[...states.values()], versions, byMessage, problems, unhandledCommands};
  }

  function filename(artifact) {
    const extensions = {markdown:'md',html:'html',react:'tsx',svg:'svg',mermaid:'mmd'};
    const languages = {javascript:'js',typescript:'ts',python:'py',ruby:'rb',rust:'rs',java:'java',
      bash:'sh',shell:'sh',css:'css',json:'json',yaml:'yml',sql:'sql',cpp:'cpp',csharp:'cs',jsx:'jsx',tsx:'tsx'};
    const clean = value => string(value).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/^\.+|\.+$/g, '').slice(0, 100) || 'artifact';
    const ext = extensions[artifact.kind] || languages[artifact.language?.toLowerCase()] || 'txt';
    return `${clean(artifact.title)}-${clean(artifact.id).slice(0,40)}-v${artifact.version}.${ext}`;
  }

  // Store-only ZIP, UTF-8 filenames, no remote compression dependency. Validated
  // against independent ZIP readers in tests. Large files fail explicitly.
  function zip(entries) {
    const encoder = new TextEncoder(), parts = [], directory = [];
    let offset = 0;
    const crc32 = bytes => {
      let crc = 0xffffffff;
      for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0);
      }
      return (crc ^ 0xffffffff) >>> 0;
    };
    entries.forEach(entry => {
      const name = encoder.encode(entry.name), data = encoder.encode(entry.content);
      if (name.length > 65535 || data.length > 0xffffffff || offset + data.length > 0xffffffff) throw Error('Source archive exceeds ZIP limits.');
      const crc = crc32(data), local = new Uint8Array(30 + name.length), l = new DataView(local.buffer);
      l.setUint32(0,0x04034b50,true); l.setUint16(4,20,true); l.setUint16(6,0x800,true);
      l.setUint16(12,0x21,true); l.setUint32(14,crc,true); l.setUint32(18,data.length,true); l.setUint32(22,data.length,true);
      l.setUint16(26,name.length,true); local.set(name,30);
      const central = new Uint8Array(46 + name.length), c = new DataView(central.buffer);
      c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x800,true);
      c.setUint16(14,0x21,true); c.setUint32(16,crc,true); c.setUint32(20,data.length,true); c.setUint32(24,data.length,true);
      c.setUint16(28,name.length,true); c.setUint32(42,offset,true); central.set(name,46);
      parts.push(local,data); directory.push(central); offset += local.length + data.length;
    });
    if (entries.length > 65535) throw Error('Too many source files for a ZIP archive.');
    const size = directory.reduce((n,x) => n+x.length,0), end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true); e.setUint16(8,entries.length,true); e.setUint16(10,entries.length,true);
    e.setUint32(12,size,true); e.setUint32(16,offset,true);
    return [...parts,...directory,end];
  }
  return {record,string,idOf,escape,conversation,selectBranch,reconstruct,kind,isArtifactTool,isWidgetTool,isVisualizationTool,isToolUse,isToolResult,inputOf,visualizationSource,legacy,stripLegacy,filename,zip};
};
