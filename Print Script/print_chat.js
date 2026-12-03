/*
 * Claude2PDF v11-pixels: chat export with widget screenshots.
 * Edit the options at the end, then paste this file into the Claude console.
 * In the preview, click "Select Claude tab" and choose the original chat tab.
 * Captures are processed locally, without audio or a recorded video file.
 * Optional artifact runtimes load from pinned CDNs in isolated frames.
 * In the print dialog, disable headers/footers and enable background graphics.
 * Help: printClaudePDF.help();  Cancel: cancelClaudePDF();
 */
(() => {
  'use strict';
  const CONFIG = Object.freeze({
    page: 'A4',
    margin: '5mm',
    landscape: false,
    theme: 'light',
    title: true,
    showMessageRoles: true,
    copySiteStyles: true,
    dataSource: 'auto',
    apiTimeout: 10000,
    scan: true,
    scrollDelay: 250,
    retries: 3,
    maxScrollSteps: 18000,
    expand: true,
    expandDelay: 80,
    expandWait: 100,
    expandRetries: 3,
    maxExpansionClicks: 18000,
    captureArtifacts: true,
    capturePixels: false,
    pixelSettle: 500,
    artifactWait: 15000,
    artifactSettle: 300,
    artifactVersions: 'latest',
    artifactMode: 'rendered',
    artifactScripts: true,
    artifactLibraries: true,
    preserveWidgetState: true,
    maxArtifactPreviews: 400,
    allowPartial: false,
    printAutomatically: true,
    imageWait: 14000,
    debug: false
  });

  const integer = (min, max) => value =>
    Number.isSafeInteger(value) && value >= min && value <= max;
  const boolean = value => typeof value === 'boolean';
  // CSS page margins: 1 to 4 explicit non-negative lengths, or literal 0.
  const marginLength = '(?:0|(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:mm|cm|pt|in|px))';
  const marginRE = new RegExp(`^${marginLength}(?:\\s+${marginLength}){0,3}$`, 'i');

  // This map is the single source of truth for validation and console help.
  const SPEC = Object.freeze({
    page: { accepted: '"A3" | "A4" | "A5" | "Letter" | "Legal"', test: v => ['A3','A4','A5','Letter','Legal'].includes(v), meaning: 'Paper size.' },
    margin: { accepted: '"0" or 1–4 nonnegative CSS lengths in mm, cm, pt, in, px (e.g. "5mm 8mm")', test: v => typeof v === 'string' && marginRE.test(v), meaning: 'Page margins in CSS top/right/bottom/left order.' },
    landscape: { accepted: 'true | false', test: boolean, meaning: 'Use landscape rather than portrait paper orientation.' },
    theme: { accepted: '"light" | "dark" | "current"', test: v => ['light','dark','current'].includes(v), meaning: 'Output color scheme; current follows Claude when available.' },
    title: { accepted: 'true | false', test: boolean, meaning: 'Add an H1 chat title before the first message.' },
    showMessageRoles: { accepted: 'true | false', test: boolean, meaning: 'Show You / Claude author labels.' },
    copySiteStyles: { accepted: 'true | false', test: boolean, meaning: 'Reuse Claude CSS where possible.' },
    dataSource: { accepted: '"auto" | "dom" | "api"', test: v => ['auto','dom','api'].includes(v), meaning: 'Combine structured data with rich DOM, restrict capture to visible DOM, or use the API alone.' },
    apiTimeout: { accepted: 'integer 1..60000 (milliseconds)', test: integer(1,60000), meaning: 'Total time budget for authenticated conversation recovery.' },
    scan: { accepted: 'true | false', test: boolean, meaning: 'Scroll through the conversation to collect virtualized messages.' },
    scrollDelay: { accepted: 'integer 0..10000 (milliseconds)', test: integer(0, 10000), meaning: 'Delay between scroll steps.' },
    retries: { accepted: 'integer 0..6', test: integer(0, 6), meaning: 'Additional full-history passes after the first pass.' },
    maxScrollSteps: { accepted: 'integer 1..100000', test: integer(1, 100000), meaning: 'Maximum scroll steps per pass.' },
    expand: { accepted: 'true | false', test: boolean, meaning: 'Expand nested disclosures, reasoning, tool steps and show-more sections.' },
    expandDelay: { accepted: 'integer 0..10000 (milliseconds)', test: integer(0, 10000), meaning: 'Minimum delay after an expansion click.' },
    expandWait: { accepted: 'integer 0..60000 (milliseconds)', test: integer(0, 60000), meaning: 'Wait for this much DOM quiet before looking for more nested controls or capturing a message.' },
    expandRetries: { accepted: 'integer 0..10', test: integer(0, 10), meaning: 'Additional attempts per control if a click produces no expansion progress.' },
    maxExpansionClicks: { accepted: 'integer 0..100000', test: integer(0, 100000), meaning: 'Maximum total expansion clicks.' },
    capturePixels: { accepted: 'true | false', test: boolean, meaning: 'Capture widgets as PNGs. Select a tab once per export.' },
    pixelSettle: { accepted: 'integer 0..10000 (milliseconds)', test: integer(0,10000), meaning: 'Wait before each screenshot.' },
    captureArtifacts: { accepted: 'true | false', test: boolean, meaning: 'Include artifact sources and previews.' },
    artifactWait: { accepted: 'integer 0..60000 (milliseconds)', test: integer(0, 60000), meaning: 'Maximum time per isolated artifact renderer; a timeout is reported as incomplete.' },
    artifactSettle: { accepted: 'integer 0..10000 (milliseconds)', test: integer(0,10000), meaning: 'Required DOM quiet after artifact fonts and images load.' },
    artifactVersions: { accepted: '"latest" | "all"', test: v=>['latest','all'].includes(v), meaning: 'Print and archive the latest artifact versions or every reconstructed version.' },
    artifactMode: { accepted: '"rendered" | "source" | "both"', test: v=>['rendered','source','both'].includes(v), meaning: 'Print artifact previews, original source, or both.' },
    artifactScripts: { accepted: 'true | false', test: boolean, meaning: 'Allow an artifact to execute only in an isolated, opaque-origin renderer.' },
    artifactLibraries: { accepted: 'true | false', test: boolean, meaning: 'Load pinned React, Babel, Mermaid and related runtimes when those artifact types need them.' },
    preserveWidgetState: { accepted: 'true | false', test: boolean, meaning: 'Print mounted interactive widgets in their current state, without reloading their frames.' },
    maxArtifactPreviews: { accepted: 'integer 0..5000', test: integer(0, 5000), meaning: 'Maximum visual previews; additional artifact sources remain available and omitted previews are reported.' },
    allowPartial: { accepted: 'true | false', test: boolean, meaning: 'Permit automatic printing with missing messages, expansions, artifacts or resources.' },
    printAutomatically: { accepted: 'true | false', test: boolean, meaning: 'Open the print dialog when the capture finishes successfully.' },
    imageWait: { accepted: 'integer 0..120000 (milliseconds)', test: integer(0, 120000), meaning: 'Maximum wait for print-preview images to load.' },
    debug: { accepted: 'true | false', test: boolean, meaning: 'Enable verbose console reporting.' },
    light: { accepted: 'true | false (legacy theme alias)', test: boolean, meaning: 'Deprecated: true means light, false means dark; do not conflict with theme.' }
  });

  function shown(value) {
    try {
      const s = JSON.stringify(value);
      if (s !== undefined) return s.length > 120 ? s.slice(0, 117) + '...' : s;
    } catch (_) {}
    try { return String(value); } catch (_) { return '<unprintable value>'; }
  }

  function validateOptions(options = {}) {
    const isRecord = options !== null &&
      typeof options === 'object' &&
      !Array.isArray(options) &&
      Object.prototype.toString.call(options) === '[object Object]';
    if (!isRecord) {
      throw new TypeError(
        '[Claude PDF] Options must be a plain object. Example: ' +
        'printClaudePDF({ page: "A4", margin: "5mm", theme: "light" }).'
      );
    }

    const errors = [];
    for (const [key, value] of Object.entries(options)) {
      const rule = Object.hasOwn(SPEC, key) ? SPEC[key] : undefined;
      if (!rule) {
        const keys = Object.keys(SPEC);
        const suggestions = keys.filter(k => k.toLowerCase().includes(key.toLowerCase().slice(0, 3)));
        errors.push(`- Unknown option "${key}". ${suggestions.length ? `Did you mean: ${suggestions.join(', ')}? ` : ''}Supported options: ${keys.join(', ')}.`);
        continue;
      }
      if (!rule.test(value)) {
        const fallback = Object.hasOwn(CONFIG, key)
          ? ` Default: ${shown(CONFIG[key])}.` : '';
        errors.push(`- "${key}" = ${shown(value)}: invalid value or type. Accepted: ${rule.accepted}.${fallback}`);
      }
    }

    if (Object.hasOwn(options, 'light') &&
        Object.hasOwn(options, 'theme') &&
        (options.theme !== (options.light ? 'light' : 'dark'))) {
      errors.push('- "light" and "theme" conflict. Use only "theme", or provide matching values.');
    }
    if (errors.length) {
      throw new TypeError(`[Claude PDF] Invalid options (${errors.length}):\n${errors.join('\n')}\n` +
        'Run printClaudePDF.help() to list all accepted options.');
    }

    const result = { ...CONFIG, ...options };
    if (Object.hasOwn(options, 'light') && !Object.hasOwn(options, 'theme')) {
      result.theme = options.light ? 'light' : 'dark';
    }
    delete result.light;
    if (result.theme === 'current') {
      const mode = document.documentElement.getAttribute('data-mode');
      result.theme = mode === 'light' || mode === 'dark'
        ? mode : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    result.light = result.theme === 'light'; // internal derived flag, not a public parameter.
    return result;
  }

  function helpOptions() {
    const data = Object.entries(SPEC).map(([name, rule]) => ({
      parameter: name,
      defaultValue: Object.hasOwn(CONFIG, name) ? shown(CONFIG[name]) : '— (alias)',
      acceptedValues: rule.accepted,
      description: rule.meaning
    }));
    console.table(data);
    console.info('Usage: printClaudePDF({ page: "A4", margin: "5mm", theme: "light", retries: 2 });');
    console.info('Validate without printing: printClaudePDF.validate({ page: "A4" });');
    console.info('Note: browser-generated headers and footers must be disabled in the print dialog.');
    return data;
  }
  const LIST = '[data-testid="transcript-list"]';
  const ROW = '[data-testid="transcript-row"]';
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const tick = () => Promise.race([
    new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    delay(90)
  ]);
  const visible = el => {
    if (!el?.isConnected) return false;
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' &&
      (el.getClientRects().length > 0 || s.display === 'contents');
  };
  const log = (...a) => console.log('[Claude PDF]', ...a);
  const safeText = s => (s || '').replace(/\s+/g, ' ').trim();
  const NUM = n => Number.isInteger(n) && n >= 0;

  function rowIndex(row) {
    const n = row.getAttribute('data-rs-index') ?? row.getAttribute('data-index');
    if (n != null && /^\d+$/.test(n)) return Number(n);
    const p = row.querySelector('[aria-posinset]')?.getAttribute('aria-posinset');
    return p && /^\d+$/.test(p) ? Number(p) - 1 : null;
  }
  function rowTotal(row) {
    const size = Number(row.querySelector('[aria-setsize]')?.getAttribute('aria-setsize'));
    if (size > 0 && Number.isSafeInteger(size)) return size;
    const i = rowIndex(row), t = Number(row.getAttribute('data-perf-row-from-tail'));
    return NUM(i) && NUM(t) ? i + t + 1 : null;
  }
  function getScroll(el) {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 12) return e;
    }
    return document.scrollingElement || document.documentElement;
  }
  function scrollToY(el, y) {
    el.scrollTop = y;
    el.dispatchEvent(new Event('scroll', { bubbles: false }));
  }
  function sourceOf(row) {
    const u = row.querySelector('[data-testid="user-message"]');
    if (u) return { kind: 'user', element: u.closest('[data-user-scope]') || u };
    const a = row.querySelector('[data-testid="assistant-message"]');
    if (a) return { kind: 'assistant', element: a.closest('[data-reply-scope]') || a };
    return null;
  }

  function rgb(value) {
    let m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(value || '');
    if (m) return m.slice(1, 4).map(Number);
    m = /^#([\da-f]{6})$/i.exec(value || '');
    if (m) return [0, 2, 4].map(x => parseInt(m[1].slice(x, x + 2), 16));
    m = /^#([\da-f]{3})$/i.exec(value || '');
    if (m) return Array.from(m[1], x => parseInt(x + x, 16));
    return null;
  }
  function lum(c) {
    const x = c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * x[0] + .7152 * x[1] + .0722 * x[2];
  }
  function contrast(c, bg = [255, 255, 255]) {
    const a = lum(c), b = lum(bg);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  }
  function accessibleColor(value) {
    const c = rgb(value);
    if (!c) return value;
    if (contrast(c) >= 5.0) return value;
    if (Math.max(...c) - Math.min(...c) < 24) return '#24272b';
    let lo = 0, hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (contrast(c.map(v => Math.round(v * mid))) >= 5) lo = mid;
      else hi = mid;
    }
    return `rgb(${c.map(v => Math.round(v * lo)).join(',')})`;
  }

  const TOGGLE = 'button,[role="button"],[aria-expanded],[data-cds-row-toggle],[data-cds-row-toggle-stretched]';
  const REASONING = [
    '[data-cds="TurnStatus"]', '[data-cds="TurnStatusStep"]',
    '[data-testid*="thinking" i]', '[data-testid*="reasoning" i]',
    '[data-cds*="Thinking" i]', '[data-cds*="Reasoning" i]'
  ].join(',');

  function chevronVector(shape) {
    const length = shape.getTotalLength();
    if (!length) return null;
    const a = shape.getPointAtLength(0), b = shape.getPointAtLength(length / 2);
    const c = shape.getPointAtLength(length);
    const x = b.x - (a.x + c.x) / 2, y = b.y - (a.y + c.y) / 2;
    if (Math.abs(a.x - c.x) < Math.abs(x) * .25 && Math.abs(a.y - c.y) > Math.abs(x)) return [x, 0];
    if (Math.abs(a.y - c.y) < Math.abs(y) * .25 && Math.abs(a.x - c.x) > Math.abs(y)) return [0, y];
    // Filled chevrons are closed outlines: the first and last points coincide.
    // Their two arms converge at the middle; a box or play triangle does not.
    const points = Array.from({ length: 64 }, (_, i) => {
      const p = shape.getPointAtLength(length * i / 64); return [p.x, p.y];
    });
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    for (const axis of [0, 1]) for (const sign of [1, -1]) {
      const along = points.map(p => p[axis] * sign), across = points.map(p => p[1 - axis]);
      const low = Math.min(...across), span = Math.max(...across) - low;
      const width = Math.max(...along) - Math.min(...along);
      if (!span || width < span * .2 || width > span) continue;
      const edgeA = [], edgeB = [], middle = [];
      points.forEach((p, i) => {
        const position = (across[i] - low) / span;
        if (position <= .15) edgeA.push(along[i]);
        if (position >= .85) edgeB.push(along[i]);
        if (Math.abs(position - .5) <= .08) middle.push(along[i]);
      });
      if (!edgeA.length || !edgeB.length || !middle.length) continue;
      if (Math.abs(average(edgeA) - average(edgeB)) < width * .3 &&
          average(middle) - Math.max(average(edgeA), average(edgeB)) > width * .45 &&
          Math.max(...middle) - Math.min(...middle) < width * .6) {
        return axis === 0 ? [sign, 0] : [0, sign];
      }
    }
    return null;
  }

  // Some Claude headers have neither aria-expanded nor an accessible label.
  // Recognize their own chevron (including a bare SVG or a rotated icon span).
  // A nested step's icon must never be mistaken for its parent's state.
  function closedChevron(control) {
    for (const icon of [control, ...control.querySelectorAll('svg,span,[data-icon],[class*="chevron" i]')]) {
      if (!visible(icon)) continue;
      const owner = icon.closest(TOGGLE);
      if (owner && owner !== control) continue;
      let vector = null, screenTransformed = false;
      const metadata = [icon.getAttribute('class'), icon.getAttribute('data-icon'),
        icon.getAttribute('data-testid'), icon.getAttribute('aria-label'),
        icon.querySelector('use')?.getAttribute('href'),
        icon.querySelector('use')?.getAttribute('xlink:href')].join(' ');
      const named = /(?:chevron|caret|triangle)[-_\s]*(right|down|left|up)/i.exec(metadata);
      const symbol = icon.childElementCount ? '' : safeText(icon.textContent);
      if (named) vector = { right: [1, 0], down: [0, 1], left: [-1, 0], up: [0, -1] }[named[1].toLowerCase()];
      else if (/^[>›❯▸▶]$/.test(symbol)) vector = [1, 0];
      else if (/^[⌄⌃˅∨▾▼]$/.test(symbol)) vector = [0, symbol === '⌃' ? -1 : 1];
      else if (icon.localName === 'svg') {
        const shapes = icon.querySelectorAll('path,polyline,line,polygon,circle,rect');
        if (shapes.length === 1 && shapes[0].matches('path,polyline')) {
          try {
            const shape = shapes[0];
            vector = chevronVector(shape);
            if (vector) {
              const matrix = shape.getScreenCTM();
              if (matrix) {
                vector = [matrix.a * vector[0] + matrix.c * vector[1], matrix.b * vector[0] + matrix.d * vector[1]];
                screenTransformed = true;
              }
            }
          } catch (_) { /* A detached or non-geometric SVG is not a chevron. */ }
        }
      }
      if (!vector) continue;
      if (icon.localName === 'svg' && !screenTransformed) {
        const m = icon.getScreenCTM();
        if (m) {
          vector = [m.a * vector[0] + m.c * vector[1], m.b * vector[0] + m.d * vector[1]];
          screenTransformed = true;
        }
      }
      // Screen CTMs include ancestor CSS transforms; do not apply them twice.
      for (let el = screenTransformed ? null : icon; el; el = el.parentElement) {
        try {
          const transform = getComputedStyle(el).transform;
          if (transform && transform !== 'none') {
            const m = new DOMMatrixReadOnly(transform), [x, y] = vector;
            vector = [m.a * x + m.c * y, m.b * x + m.d * y];
          }
        } catch (_) {}
        if (el === control) break;
      }
      const direction = getComputedStyle(control).direction === 'rtl' ? -1 : 1;
      if (vector[0] * direction > Math.abs(vector[1]) * 1.5) return true;
    }
    return false;
  }

  // Stay within the transcript. Exclude navigation, menus and file openers.
  function expandableButtons(row) {
    return [...row.querySelectorAll(`${TOGGLE},details,[onclick],[class*="cursor-pointer"]`)]
      .filter(el => {
        if (!visible(el)) return false;
        if (el.localName === 'details') return !el.open;
        if (el.closest('a[href],[role="link"],[inert],[data-testid="message-actions"],[data-testid="user-message-actions"],[data-testid="file-card-open"],[data-cds="CardLink"]') ||
            (el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false')) return false;
        const expanded = el.getAttribute('aria-expanded');
        if (expanded === 'true') return false;
        if (expanded === 'false') return true;
        const toggle = el.matches('[data-cds-row-toggle]') || el.hasAttribute('data-cds-row-toggle-stretched');
        const state = el.getAttribute('data-state') || el.getAttribute('data-expanded');
        if (toggle || (el.closest(REASONING) && el.hasAttribute('aria-controls'))) {
          if (/^(open|expanded|true)$/.test(state)) return false;
          if (/^(closed|collapsed|false)$/.test(state)) return true;
        }
        // Avoid clicking both a stretched row wrapper and its actual trigger.
        if (!el.matches('button,[role="button"]') && el.querySelector(TOGGLE)) return false;
        const label = safeText(el.getAttribute('aria-label') || el.textContent);
        // Match Claude's English and Spanish UI labels.
        if (/^(mostrar (más|todo|pasos)|ver más|expandir|desplegar|show more|view more|see more|expand all|more steps)(\b|$)/i.test(label)) {
          return el.matches(TOGGLE);
        }
        return closedChevron(el);
      });
  }
  function toggleKey(el) {
    // Include the complete DOM path: siblings and nested controls often share
    // a step/item key, a label, or even aria-controls during React rendering.
    const row = el.closest(ROW);
    const path = [];
    for (let node = el; node && node !== row; node = node.parentElement) {
      path.push(`${node.localName}:${[...node.parentElement.children].indexOf(node)}`);
    }
    return `${row ? rowIndex(row) : '?'}:${path.reverse().join('/')}`;
  }

  function liveRow(index, fallback) {
    const rows = [...(document.querySelector(LIST)?.querySelectorAll(ROW) || [])];
    return NUM(index) ? rows.find(row => rowIndex(row) === index) || null
      : fallback?.isConnected ? fallback : null;
  }

  async function settleExpansion(resolveRow, cfg, assertRunning, afterClick) {
    const start = Date.now();
    let changed = start, observed = null;
    const observer = new MutationObserver(() => { changed = Date.now(); });
    const quiet = cfg.expandWait, minimum = afterClick ? cfg.expandDelay : 0;
    // Bound continuously mutating/spinning UI; report it as incomplete.
    const maximum = Math.max(10000, quiet * 4, minimum * 2);
    try {
      do {
        assertRunning();
        const row = resolveRow();
        if (!row) return false;
        if (row !== observed) {
          observer.disconnect(); observed = row; changed = Date.now();
          observer.observe(row, { subtree: true, childList: true, characterData: true,
            attributes: true, attributeFilter: ['aria-expanded', 'aria-busy', 'aria-disabled',
              'data-state', 'data-expanded', 'open', 'hidden', 'disabled', 'class', 'style'] });
        }
        const now = Date.now();
        const busy = row.matches('[aria-busy="true"]') || !!row.querySelector('[aria-busy="true"]');
        if (!busy && now - start >= minimum && now - changed >= quiet) {
          await tick();
          // A render may have landed during the animation frames.
          if (resolveRow() === row && Date.now() - changed >= quiet) return true;
        }
        if (now - start >= maximum) return false;
        await delay(Math.max(20, Math.min(100, quiet || minimum || 20)));
      } while (true);
    } finally { observer.disconnect(); }
  }

  // Keep the dimensions of file previews, SVGs, icons, and card content.
  // Remove clipping only from known expandable or scrollable text containers.
  function applyLightStyles(node) {
    for (const el of [node, ...node.querySelectorAll('*')]) {
      if (el.hasAttribute?.('data-mode')) el.setAttribute('data-mode', 'light');
      const style = el.style;
      if (!style) continue;
      const canUnclip = el.matches([
        '[data-testid="user-message"]',
        '[data-cds="TurnStatus"]',
        '[data-cds="TurnStatusStep"]',
        '[class*="max-h-"]',
        '[class*="overflow-y-"]',
        '.code-block__code',
        'pre'
      ].join(','));
      if (canUnclip) {
        for (const property of ['max-height', 'min-height', 'mask-image', '-webkit-mask-image']) {
          style.removeProperty(property);
        }
        // Only undo explicit heights when they are text-container clipping.
        if (el.matches('[class*="max-h-"],[data-testid="user-message"],pre')) {
          style.removeProperty('height');
        }
        if (/^(hidden|clip|auto|scroll)$/.test(style.overflowY)) {
          style.removeProperty('overflow-y');
        }
      }
      if (/^(sticky|fixed)$/.test(style.position)) style.position = 'static';
      const foreground = style.color;
      if (foreground && !el.closest('svg')) {
        const parsed = rgb(foreground);
        if (parsed && contrast(parsed) < 4.5) {
          style.setProperty('color', accessibleColor(foreground), 'important');
        }
      }
      // Do not discard thumbnail backgrounds or user-selected highlights.
      const background = rgb(style.backgroundColor);
      if (background && lum(background) < .22 &&
          !el.closest('svg,figure,[data-testid="file-thumbnail"]') &&
          !el.matches('img,canvas,video')) {
        style.removeProperty('background-color');
      }
    }
  }

  // Freeze readable pixels while the source document and its blob URLs exist.
  // Cross-origin images may taint a canvas; keep their absolute URL instead.
  // This helper is also serialized into the isolated artifact renderer.
  function staticImageSource(image) {
    const src = image.currentSrc || image.src || '';
    if (!image.complete || !image.naturalWidth || /^data:image\//i.test(src)) return src;
    try {
      const canvas = image.ownerDocument.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) return src;
      context.drawImage(image, 0, 0);
      const data = canvas.toDataURL('image/png');
      return data.startsWith('data:image/png;') ? data : src;
    } catch (_) { return src; }
  }

  // Original visual elements, including Claude's rounded file cards and SVGs.
  function cloneMessage(source, kind) {
    const cloned = source.cloneNode(true);
    const originals = source.querySelectorAll('img');
    cloned.querySelectorAll('img').forEach((img, i) => {
      const src = originals[i] && staticImageSource(originals[i]);
      if (src) img.setAttribute('src', src);
      img.removeAttribute('srcset'); img.removeAttribute('sizes');
      img.setAttribute('loading', 'eager'); img.setAttribute('decoding', 'sync');
    });
    const rawCanvases = source.querySelectorAll('canvas');
    cloned.querySelectorAll('canvas').forEach((canvas, i) => {
      if(canvas.hasAttribute('data-cp-pixel-key')) {
        const placeholder=document.createElement('div');
        placeholder.setAttribute('data-cp-pixel-key',canvas.getAttribute('data-cp-pixel-key'));
        canvas.replaceWith(placeholder);return;
      }
      try {
        const image = document.createElement('img');
        image.src = rawCanvases[i].toDataURL('image/png');
        if (!image.src.startsWith('data:image/png;')) throw Error('Empty canvas');
        image.width = rawCanvases[i].width; image.height = rawCanvases[i].height;
        image.alt = rawCanvases[i].getAttribute('aria-label') || 'Chart';
        image.className = 'cp-snapshot';
        canvas.replaceWith(image);
      } catch (_) {
        const warning = document.createElement('span');
        warning.setAttribute('data-cp-missing-image', '');
        warning.textContent = '[Canvas image could not be captured]'; canvas.replaceWith(warning);
      }
    });
    cloned.querySelectorAll('script,style,noscript,video,audio,object,embed').forEach(el => {
      if (el.matches('video')) {
        if(el.hasAttribute('data-cp-pixel-key')) {
          const placeholder=document.createElement('div');
          placeholder.setAttribute('data-cp-pixel-key',el.getAttribute('data-cp-pixel-key'));
          el.replaceWith(placeholder);return;
        }
        const image = document.createElement('img');
        image.alt = 'Video preview';
        image.src = el.poster || '';
        if (image.src) el.replaceWith(image);
        else el.replaceWith(document.createTextNode('[Interactive video]'));
      } else if (el.matches('object,embed')) {
        const ref = document.createElement('span');
        ref.textContent = '[Embedded resource: ' + (el.getAttribute('data') || el.getAttribute('src') || '') + ']';
        el.replaceWith(ref);
      } else el.remove();
    });
    cloned.querySelectorAll([
      '[data-testid="user-message-actions"]','[data-testid="message-actions"]',
      '[data-testid="failed-send-status-region"]','[data-testid="jump-to-latest"]',
      '[role="tooltip"]','[data-cds="Tooltip"]','[data-testid="action-bar-retry"]'
    ].join(',')).forEach(el => el.remove());
    // Keep file cards in their original markup; remove only their action controls.
    cloned.querySelectorAll('button,[role="button"]').forEach(el => {
      // Image thumbnails and rendered artifacts are often clickable wrappers.
      // Keep their visual children without retaining the interactive button.
      if (el.querySelector('img,picture,canvas,iframe,svg[role="img"],svg text,[data-cp-missing-image],[data-cp-pixel-key]')) {
        const wrapper = document.createElement('div');
        for (const attr of [...el.attributes]) {
          if (!['role','tabindex','type','disabled','data-cds-row-toggle','data-cds-row-toggle-stretched'].includes(attr.name) && !attr.name.toLowerCase().startsWith('on')) {
            wrapper.setAttribute(attr.name, attr.value);
          }
        }
        wrapper.classList.add('cp-visual-wrapper');
        wrapper.append(...el.childNodes); el.replaceWith(wrapper); return;
      }
      // A role=button wrapper can contain its entire expanded panel. Preserve
      // that content instead of deleting it together with the trigger.
      if (el.localName !== 'button' && el.getAttribute('aria-expanded') === 'true' &&
          el.querySelector('p,pre,details,[role="region"],[data-cds="TurnStatusStep"]')) {
        for (const name of ['role', 'tabindex', 'onclick', 'data-cds-row-toggle', 'data-cds-row-toggle-stretched']) el.removeAttribute(name);
        return;
      }
      if (el.matches('[data-testid="file-card-open"],[data-cds="CardLink"]')) {
        el.removeAttribute('role'); el.removeAttribute('tabindex');
        return;
      }
      const desc = safeText(el.textContent || el.getAttribute('aria-label'));
      if (el.closest('[data-testid="file-card-block"]') && desc.length > 14) {
        const span = document.createElement('span'); span.textContent = desc;
        el.replaceWith(span);
      } else el.remove();
    });
    cloned.querySelectorAll('input,select,textarea').forEach(el => {
      const content = document.createElement('span');
      content.textContent = el.value || '';
      el.replaceWith(content);
    });
    cloned.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
    cloned.querySelectorAll('details').forEach(el => el.open = true);
    for (const el of [cloned, ...cloned.querySelectorAll('*')]) {
      for (const attr of [...el.attributes]) if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name);
    }
    cloned.querySelectorAll('iframe').forEach(f => {
      // Never restart a source frame's scripts in the printable page. Readable
      // frames receive a static snapshot below; other content needs API recovery.
      f.removeAttribute('src'); f.removeAttribute('srcdoc'); f.setAttribute('sandbox','');
      f.setAttribute('data-cp-iframe', '');
    });
    cloned.querySelectorAll('a[href]').forEach(a => {
      if (/^javascript:/i.test(a.getAttribute('href'))) a.removeAttribute('href');
      else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    });
    if (kind === 'user') cloned.classList.add('cp-user-original');
    // Light-theme adjustments are applied only when printing in light mode.
    if (window.__claudePdfLightMode) applyLightStyles(cloned);
    return cloned;
  }

  function css(cfg) {
    const white = cfg.light;
    const ink = white ? '#202124' : '#f2f1ed';
    const muted = white ? '#575c63' : '#c2bfba';
    const bg = white ? '#ffffff' : '#1e1e1e';
    const card = white ? '#f5f4f1' : '#30302f';
    const code = white ? '#f5f6f8' : '#282a2d';
    const border = white ? '#dedfdf' : '#505254';
    return `
@page { size: ${cfg.page} ${cfg.landscape ? 'landscape' : 'portrait'}; margin: ${cfg.margin}; }
@page { @top-left {content:none;} @top-center {content:none;} @top-right {content:none;}
        @bottom-left {content:none;} @bottom-center {content:none;} @bottom-right {content:none;} }
:root { color-scheme:${white ? 'light' : 'dark'}!important; }
html,body { width:auto!important;height:auto!important;max-height:none!important;min-height:0!important;
  margin:0!important;padding:0!important;overflow:visible!important;background:${bg}!important;color:${ink}!important; }
html,body,.cp-chat { -webkit-print-color-adjust:exact!important;print-color-adjust:exact!important; }
body { font-family:Arial,Helvetica,sans-serif!important;font-size:14px!important;line-height:1.48!important; }
.cp-chat { margin:0 auto!important;max-width:780px!important;width:100%!important;
  display:block!important;overflow:visible!important;color:${ink}!important; }
.cp-title { display:block!important;font-family:Arial,Helvetica,sans-serif!important;
  font-weight:700!important;font-size:22px!important;line-height:1.3!important;
  margin:0 0 1.3em!important;padding:0!important;color:${ink}!important;break-after:avoid!important; }
.cp-entry { display:flow-root!important;position:relative!important;overflow:visible!important;
  height:auto!important;max-height:none!important;width:100%!important;
  margin:0 0 22px!important;padding:0 0 5px!important;break-inside:auto!important; }
.cp-entry > .cp-body { display:flow-root!important;max-width:100%!important;width:100%!important;
  min-width:0!important;overflow:visible!important;overflow-wrap:normal!important; }
.cp-entry[data-role="user"] > .cp-body { max-width:100%!important; }
.cp-entry .cp-body *:not(svg):not(path):not(line):not(circle):not(rect):not(polygon):not(polyline) {
  box-sizing:border-box; }
.cp-entry :is(.text-primary,.text-heading,[data-cds="Prose"],.prose) { color:${ink}!important; }
.cp-entry :is(.text-secondary,.text-tertiary,.text-muted) {color:${muted}!important;}
.cp-entry :is([data-cds="TurnStatus"],[data-cds="TurnStatusStep"]) {
  break-inside:auto!important;max-height:none!important;overflow:visible!important; }
.cp-entry :is([data-cds="TurnStatus"],[data-cds="TurnStatusStep"]) [data-cds-row] {
  break-after:avoid!important; }
.cp-entry :is(.overflow-y-auto,.overflow-y-hidden,.overflow-y-clip,.overflow-x-auto,.overflow-x-clip,
  [class*="max-h-"],[class*="overflow-hidden"],[style*="max-height"], [style*="maxHeight"]) {
  overflow:visible!important;max-height:none!important;height:auto!important;
  mask-image:none!important;-webkit-mask-image:none!important;clip-path:none!important; }
.cp-entry [data-testid="user-message"] {max-height:none!important;overflow:visible!important;}
.cp-entry [data-cds="UserMessage"],.cp-entry .cp-user-original {max-width:100%!important;}
.cp-entry [data-role="user"] {color:${ink}!important;}
.cp-entry[data-role="user"] .group\\/bubble { background:${card}!important;color:${ink}!important;
  border-radius:13px!important;max-width:92%!important;width:fit-content!important;
  margin-left:auto!important;overflow:visible!important; }
.cp-entry[data-role="user"] .group\\/bubble :is(p,span,div) {color:${ink};}
.cp-entry :is(h1,h2,h3,h4,h5,h6) {color:${ink}!important;break-after:avoid!important;}
.cp-entry :is(p,li,blockquote,td,th) {overflow-wrap:break-word;word-break:normal;orphans:2;widows:2;}
.cp-entry :is(pre,pre *,code,[data-code-line-group]) {
  font-family:"DejaVu Sans Mono",Consolas,"Liberation Mono",monospace!important;
  font-size:10.8px!important;line-height:1.43!important;
  white-space:pre-wrap!important;overflow-wrap:anywhere!important;word-break:break-word!important;tab-size:4!important; }
.cp-entry pre,.cp-entry .code-block__code {overflow:visible!important;max-height:none!important;height:auto!important;
  break-inside:auto!important;page-break-inside:auto!important; }
.cp-entry .code-block__code {background:${code}!important;border-radius:7px!important;}
.cp-entry :is([data-code-line-group],.code-line) {break-inside:avoid!important;}
.cp-entry :is(img,canvas,video) {max-width:100%!important;height:auto;object-fit:contain!important;}
.cp-entry img {max-height:245mm!important;}
.cp-entry .cp-visual-wrapper {display:block!important;visibility:visible!important;}
.cp-pixel-figure {display:block!important;width:100%!important;max-width:100%!important;margin:10px 0!important;
  padding:0!important;break-inside:avoid!important;page-break-inside:avoid!important;}
.cp-pixel-snapshot {display:block!important;position:static!important;width:100%!important;max-width:100%!important;
  height:auto!important;max-height:245mm!important;object-fit:contain!important;}
.cp-pixel-figure figcaption {font:11px/1.4 Arial,sans-serif;margin-top:5px;color:${muted};}
.cp-entry svg {max-width:100%!important;}
.cp-entry :is(img,figure,[data-testid="file-card-block"],tr,.cp-artifact) {
  break-inside:avoid!important;page-break-inside:avoid!important; }
.cp-entry [data-testid="file-card-block"] {border-radius:11px!important;overflow:hidden!important;
  border:1px solid ${border}!important;background:${card}!important; }
.cp-entry [data-cds="Card"] {border-radius:12px!important;}
.cp-entry .cds-card-fill {border-radius:inherit!important;}
.cp-entry table {max-width:100%!important;width:100%!important;border-collapse:collapse!important;table-layout:auto!important;}
.cp-entry :is(th,td) {white-space:normal!important;word-break:break-word!important;border-bottom:1px solid ${border};padding:5px 7px!important;}
.cp-entry a[href] {color:${white?'#165caa':'#8dc5ff'}!important;}
.cp-entry :is([data-cds="Prose"],.prose) {max-height:none!important;overflow:visible!important;}
.cp-entry [data-cds="Icon"] {font-family:inherit;}
.cp-entry iframe[data-cp-iframe] {border:1px solid ${border};border-radius:9px;max-width:100%!important;}
/* Only apply these classes when a measured print layout actually collapses. */
.cp-entry .cp-print-reflow-parent {display:flex!important;flex-wrap:wrap!important;
  justify-content:flex-start!important;align-items:flex-start!important;gap:9px!important;
  max-width:100%!important;}
.cp-entry .cp-print-reflow-child {flex:1 1 250px!important;
  width:auto!important;min-width:min(100%,220px)!important;max-width:100%!important;
  overflow-wrap:break-word!important;word-break:normal!important;}
.cp-entry .cp-print-reflow-item {width:100%!important;min-width:min(100%,220px)!important;
  max-width:100%!important;overflow-wrap:break-word!important;word-break:normal!important;}
.cp-entry .cp-print-reflow-grid {display:grid!important;
  grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))!important;
  gap:10px!important;max-width:100%!important;}
.cp-artifact {display:block!important;max-width:100%!important;width:100%;
  margin:9px 0 13px!important;padding:0!important;border-radius:10px!important;
  background:${bg}!important;overflow:hidden!important;}
.cp-artifact img {display:block;width:auto;max-width:100%!important;height:auto!important;
  max-height:245mm!important;object-fit:contain!important;border:1px solid ${border};border-radius:10px!important;}
.cp-artifact figcaption {font:11px/1.4 Arial,sans-serif;color:${muted};margin:5px 0 0;}
.cp-author {font:600 11px/1.4 Arial,sans-serif;color:${muted};margin:0 0 7px!important;break-after:avoid!important;}
.cp-entry[data-role="user"] > .cp-author {text-align:right;}
.cp-entry[data-role="assistant"] > .cp-author {color:${white?'#a35034':'#dfa17a'};}
.cp-warning {border:1px solid #dca86d!important;border-radius:8px;background:#fff9ec!important;
  color:#603b13!important;padding:10px 13px;margin:0 0 16px;}
.cp-warning button {padding:6px 10px;margin:6px;cursor:pointer;}
.cp-toolbar {display:flex;gap:10px;flex-wrap:wrap;margin:0 0 20px;font:14px Arial,sans-serif;}
.cp-toolbar button {padding:8px 12px;cursor:pointer;}
.cp-artifacts {margin-top:30px;break-before:page;}
.cp-artifact-document {display:block;overflow:visible;max-height:none;margin:0 0 24px;break-inside:auto;}
.cp-artifact-document + .cp-artifact-document {break-before:page;}
.cp-artifact-document h2 {break-after:avoid;}
.cp-artifact-view {display:block;max-width:100%;overflow:visible;height:auto;max-height:none;}
.cp-artifact-source {font:11px/1.45 monospace;white-space:pre-wrap;overflow-wrap:anywhere;break-inside:auto;}
.cp-artifacts table {border-collapse:collapse;max-width:100%;width:100%;}
.cp-artifacts th,.cp-artifacts td {padding:5px 7px;border:1px solid ${border};}
.cp-artifacts pre {white-space:pre-wrap;overflow-wrap:anywhere;max-height:none;overflow:visible;}
.cp-artifacts :is(img,svg) {max-width:100%;height:auto;}
.cp-artifacts :is(h1,h2,h3) {break-after:avoid;}
.cp-artifacts tr {break-inside:avoid;}
.cp-entry [data-cds-row-toggle],.cp-entry [data-testid="message-actions"],.cp-entry [data-testid="user-message-actions"],
.cp-entry :is(button,[role="tooltip"],[data-testid="action-bar-retry"]) {display:none!important;}
@media print {
  html,body,.cp-chat,.cp-entry {overflow:visible!important;}
  .cp-entry {break-inside:auto!important;}
  .cp-toolbar,.cp-warning button {display:none!important;}
}
`;
  }

  // A 1920px desktop layout can leave flex/grid search cards 20px wide
  // when transplanted into an A4 page. Repair ONLY measured narrow cards,
  // rather than globally changing every nested flexbox or wrapping words.
  function repairNarrowPrintLayouts(doc, main) {
    let repairs = 0;
    const pageWidth = main.getBoundingClientRect().width;
    if (pageWidth < 220) return repairs;
    const candidates = [...main.querySelectorAll('a,p,li,div,section,article')]
      .filter(el => {
        if (el.closest('pre,code,svg,.cp-warning,.cp-author')) return false;
        if (el.querySelector('pre,code,svg,table')) return false;
        const txt = safeText(el.textContent);
        if (txt.length < 48 || el.getClientRects().length === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 8 && r.width < 110 && r.height > 40;
      })
      .sort((a,b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length);

    for (const target of candidates) {
      let child = target;
      if (child.getBoundingClientRect().width >= 150) continue;
      for (let level = 0; level < 10 && child.parentElement; level++) {
        const parent = child.parentElement;
        if (parent === main || parent.classList.contains('cp-entry')) break;
        const parentWidth = parent.getBoundingClientRect().width;
        if (parentWidth >= 220 && child.getBoundingClientRect().width < 135) {
          const display = doc.defaultView.getComputedStyle(parent).display;
          if (display.includes('grid')) {
            parent.classList.add('cp-print-reflow-grid');
            child.classList.add('cp-print-reflow-item');
          } else if (display.includes('flex')) {
            parent.classList.add('cp-print-reflow-parent');
            child.classList.add('cp-print-reflow-child');
          } else {
            child.classList.add('cp-print-reflow-item');
          }
          repairs++;
          break;
        }
        child = parent;
      }
    }
    return repairs;
  }

  // BEGIN GENERATED ARTIFACT SUPPORT
  /* Vendored Markdown renderer (MIT).
   * MIT License
   *
   * Copyright (c) 2026 Mostafa Ebrahimi
   *
   * Permission is hereby granted, free of charge, to any person obtaining a copy
   * of this software and associated documentation files (the "Software"), to deal
   * in the Software without restriction, including without limitation the rights
   * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   * copies of the Software, and to permit persons to whom the Software is
   * furnished to do so, subject to the following conditions:
   *
   * The above copyright notice and this permission notice shall be included in all
   * copies or substantial portions of the Software.
   *
   * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   * SOFTWARE.
   */
  const Core = (function createArtifactCore() {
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
})();
  const Markdown = (() => { const self = {};
/*
 * Minimal, dependency-free Markdown -> HTML renderer.
 *
 * Scope is deliberately CommonMark-ish rather than complete: headings, fenced
 * and indented code, lists (nested), blockquotes, GFM tables, thematic breaks,
 * paragraphs, and the usual inline set. Raw HTML in the source is escaped
 * rather than passed through, because the output of this renderer is written
 * straight into a file the user opens locally.
 *
 * Exposed as `self.ArtifactMD` so it can be shared by the content script, the
 * popup and the print page without a bundler.
 */
(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    const trimmed = String(url || '').trim();
    if (/^(javascript|vbscript|file):/i.test(trimmed)) return '#';
    return escapeAttr(trimmed);
  }

  function slugify(text) {
    return String(text)
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 64);
  }

  /* ---------------------------------------------------------------- inline */

  function inline(src) {
    let text = escapeHtml(src);

    // Pull code spans out first so nothing else rewrites their contents.
    const codeSpans = [];
    text = text.replace(/(`+)([\s\S]*?)\1/g, function (_m, _ticks, body) {
      codeSpans.push('<code>' + body.replace(/^ | $/g, '') + '</code>');
      return '\u0000CODE' + (codeSpans.length - 1) + '\u0000';
    });

    text = text
      // images before links: ![alt](src "title")
      .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
        (_m, alt, src2, title) =>
          `<img src="${safeUrl(src2)}" alt="${escapeAttr(alt)}"${title ? ` title="${escapeAttr(title)}"` : ''}>`)
      .replace(/\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
        (_m, label, href, title) =>
          `<a href="${safeUrl(href)}"${title ? ` title="${escapeAttr(title)}"` : ''}>${label}</a>`)
      // autolinks (angle brackets survived escaping as &lt; / &gt;)
      .replace(/&lt;((?:https?|mailto):[^\s&]+)&gt;/g,
        (_m, href) => `<a href="${safeUrl(href)}">${escapeHtml(href)}</a>`)
      .replace(/~~([\s\S]+?)~~/g, '<del>$1</del>')
      .replace(/\*\*\*([^\s*][\s\S]*?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^\s*][\s\S]*?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\w*])\*([^\s*][\s\S]*?)\*(?![\w*])/g, '$1<em>$2</em>')
      .replace(/(^|[^\w_])__([^\s_][\s\S]*?)__(?![\w_])/g, '$1<strong>$2</strong>')
      .replace(/(^|[^\w_])_([^\s_][\s\S]*?)_(?![\w_])/g, '$1<em>$2</em>')
      // hard line break: two trailing spaces
      .replace(/ {2,}\n/g, '<br>\n');

    return text.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeSpans[Number(i)]);
  }

  /* ----------------------------------------------------------------- blocks */

  const RE_FENCE = /^(\s{0,3})(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
  const RE_HEADING = /^(\s{0,3})(#{1,6})\s+(.*?)\s*#*\s*$/;
  const RE_HR = /^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/;
  const RE_BULLET = /^(\s*)([-*+])\s+(.*)$/;
  const RE_ORDERED = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;
  const RE_QUOTE = /^\s{0,3}>\s?(.*)$/;
  const RE_TABLE_SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

  function isBlank(line) {
    return /^\s*$/.test(line);
  }

  function listMarker(line) {
    const b = RE_BULLET.exec(line);
    if (b) return { indent: b[1].length, ordered: false, start: 1, text: b[3] };
    const o = RE_ORDERED.exec(line);
    if (o) return { indent: o[1].length, ordered: true, start: Number(o[2]), text: o[3] };
    return null;
  }

  function splitRow(row) {
    let line = row.trim();
    if (line.startsWith('|')) line = line.slice(1);
    if (line.endsWith('|') && !line.endsWith('\\|')) line = line.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\' && line[i + 1] === '|') { cur += '|'; i++; continue; }
      if (line[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
      cur += line[i];
    }
    cells.push(cur.trim());
    return cells;
  }

  function alignments(sepRow) {
    return splitRow(sepRow).map((cell) => {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      if (left && right) return 'center';
      if (right) return 'right';
      if (left) return 'left';
      return '';
    });
  }

  function parseBlocks(lines, opts) {
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (isBlank(line)) { i++; continue; }

      // fenced code
      const fence = RE_FENCE.exec(line);
      if (fence) {
        const marker = fence[2];
        const lang = fence[3] || '';
        const body = [];
        i++;
        while (i < lines.length) {
          const closing = RE_FENCE.exec(lines[i]);
          if (closing && closing[2][0] === marker[0] && closing[2].length >= marker.length && !closing[3]) {
            i++;
            break;
          }
          body.push(lines[i]);
          i++;
        }
        out.push(
          `<pre class="md-code"${lang ? ` data-lang="${escapeAttr(lang)}"` : ''}><code${lang ? ` class="language-${escapeAttr(lang)}"` : ''}>` +
          escapeHtml(body.join('\n')) +
          '</code></pre>'
        );
        continue;
      }

      // heading
      const heading = RE_HEADING.exec(line);
      if (heading) {
        const level = heading[2].length;
        const text = inline(heading[3]);
        const id = slugify(heading[3]);
        out.push(`<h${level} id="${escapeAttr(id)}">${text}</h${level}>`);
        if (opts && opts.toc) opts.toc.push({ level, text, id });
        i++;
        continue;
      }

      // thematic break
      if (RE_HR.test(line)) { out.push('<hr>'); i++; continue; }

      // blockquote
      if (RE_QUOTE.test(line)) {
        const inner = [];
        while (i < lines.length && (RE_QUOTE.test(lines[i]) || (!isBlank(lines[i]) && inner.length))) {
          const m = RE_QUOTE.exec(lines[i]);
          inner.push(m ? m[1] : lines[i]);
          i++;
        }
        out.push('<blockquote>' + parseBlocks(inner, opts) + '</blockquote>');
        continue;
      }

      // table
      if (line.includes('|') && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        const header = splitRow(line);
        const align = alignments(lines[i + 1]);
        i += 2;
        const rows = [];
        while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        const th = header
          .map((cell, idx) => `<th${align[idx] ? ` style="text-align:${align[idx]}"` : ''}>${inline(cell)}</th>`)
          .join('');
        const tb = rows
          .map((row) => '<tr>' + header
            .map((_c, idx) => `<td${align[idx] ? ` style="text-align:${align[idx]}"` : ''}>${inline(row[idx] || '')}</td>`)
            .join('') + '</tr>')
          .join('');
        out.push(`<div class="md-table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
        continue;
      }

      // list
      const marker = listMarker(line);
      if (marker) {
        const consumed = parseList(lines, i, marker.indent, opts);
        out.push(consumed.html);
        i = consumed.next;
        continue;
      }

      // indented code block
      if (/^ {4}\S/.test(line)) {
        const body = [];
        while (i < lines.length && (/^ {4}/.test(lines[i]) || isBlank(lines[i]))) {
          if (isBlank(lines[i]) && !/^ {4}/.test(lines[i + 1] || '')) break;
          body.push(lines[i].slice(4));
          i++;
        }
        out.push('<pre class="md-code"><code>' + escapeHtml(body.join('\n')) + '</code></pre>');
        continue;
      }

      // paragraph
      const para = [];
      while (
        i < lines.length &&
        !isBlank(lines[i]) &&
        !RE_FENCE.test(lines[i]) &&
        !RE_HEADING.test(lines[i]) &&
        !RE_HR.test(lines[i]) &&
        !RE_QUOTE.test(lines[i]) &&
        !listMarker(lines[i])
      ) {
        para.push(lines[i]);
        i++;
      }
      out.push('<p>' + inline(para.join('\n')) + '</p>');
    }

    return out.join('\n');
  }

  function parseList(lines, start, baseIndent, opts) {
    const first = listMarker(lines[start]);
    const ordered = first.ordered;
    const items = [];
    let i = start;
    let loose = false;

    while (i < lines.length) {
      const marker = listMarker(lines[i]);
      if (!marker || marker.indent < baseIndent) break;
      if (marker.indent > baseIndent + 1 && items.length === 0) break;
      if (marker.ordered !== ordered && marker.indent === baseIndent) break;
      if (marker.indent > baseIndent) {
        // deeper list: belongs to the previous item
        const nested = parseList(lines, i, marker.indent, opts);
        if (items.length) items[items.length - 1].push('\u0000NESTED' + nested.html.length + '\u0000' + nested.html);
        i = nested.next;
        continue;
      }

      const body = [marker.text];
      i++;
      // continuation lines: blank lines followed by indented content, or lazy text
      while (i < lines.length) {
        if (isBlank(lines[i])) {
          const nextIdx = i + 1;
          const next = lines[nextIdx];
          if (next !== undefined && /^\s+\S/.test(next) && (next.match(/^\s*/)[0].length > baseIndent)) {
            loose = true;
            body.push('');
            i++;
            continue;
          }
          break;
        }
        const m = listMarker(lines[i]);
        if (m && m.indent <= baseIndent) break;
        if (m && m.indent > baseIndent) break; // handled as nested on the outer loop
        body.push(lines[i].replace(new RegExp('^\\s{0,' + (baseIndent + 4) + '}'), ''));
        i++;
      }
      items.push(body);
    }

    const html = items
      .map((body) => {
        const nestedParts = [];
        const own = [];
        body.forEach((entry) => {
          if (typeof entry === 'string' && entry.startsWith('\u0000NESTED')) {
            nestedParts.push(entry.slice(entry.indexOf('\u0000', 1) + 1));
          } else {
            own.push(entry);
          }
        });
        const checkbox = /^\[([ xX])\]\s+/.exec(own[0] || '');
        let prefix = '';
        if (checkbox) {
          own[0] = own[0].slice(checkbox[0].length);
          prefix = `<input type="checkbox" disabled${/x/i.test(checkbox[1]) ? ' checked' : ''}> `;
        }
        const rendered = loose || own.some(isBlank) || own.length > 1
          ? parseBlocks(own, opts)
          : inline(own.join('\n'));
        return `<li>${prefix}${rendered}${nestedParts.join('')}</li>`;
      })
      .join('\n');

    const startAttr = ordered && first.start !== 1 ? ` start="${first.start}"` : '';
    return {
      html: ordered ? `<ol${startAttr}>${html}</ol>` : `<ul>${html}</ul>`,
      next: i,
    };
  }

  /**
   * @param {string} src markdown source
   * @param {{toc?: Array}} [options] pass `{toc: []}` to collect headings
   * @returns {string} HTML
   */
  function render(src, options) {
    const lines = String(src == null ? '' : src)
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, '    ')
      .split('\n');
    return parseBlocks(lines, options || {});
  }

  global.ArtifactMD = { render, escapeHtml, escapeAttr, slugify, inline };
})(typeof self !== 'undefined' ? self : this);


return self.ArtifactMD; })();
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
      const source=found && (found.expansion.complete || found.pixelCaptures?.length) ? found : {...apiMessage(message,doc,api.model,cfg.captureArtifacts),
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
    const files = [...(message.files || []), ...(message.attachments || [])], usedFiles = new Set();
    const appendImage = (url, label, reference) => {
      try {
        const absolute = new URL(url || '', location.href);
        if (!url || (!['http:','https:','blob:'].includes(absolute.protocol) &&
            !/^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml);/i.test(url))) throw Error('Unsupported image URL');
        const image = doc.createElement('img');
        image.src = absolute.href; image.alt = label || 'Conversation image';
        image.loading = 'eager'; image.decoding = 'sync'; body.append(image);
      } catch (_) { pre('Image reference (not recovered)', reference); }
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
        const file = block.file_uuid && files.find(x=>[x.file_uuid,x.uuid,x.id].includes(block.file_uuid));
        if (file) usedFiles.add(file);
        const source = block.source;
        const url = source?.type === 'base64' && /^image\/(?:png|jpeg|gif|webp|avif|svg\+xml)$/i.test(source.media_type || '')
          ? `data:${source.media_type};base64,${source.data || ''}`
          : file?.preview_asset?.url || file?.preview_url || source?.url;
        appendImage(url, file?.file_name, block);
      } else pre(Core.isToolUse(block) ? `Tool: ${block.name || 'unknown'}` : Core.isToolResult(block) ? 'Tool result' : `Content: ${block.type || 'unknown'}`,block);
    }
    for (const file of files) {
      if (!usedFiles.has(file) && (file.file_kind==='image' || /^image\//i.test(file.content_type || file.mime_type || ''))) {
        appendImage(file.preview_asset?.url || file.preview_url || file.url, file.file_name, file);
        usedFiles.add(file);
        if (!file.extracted_content && !file.extracted_text) continue;
      }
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
    let copy=root.cloneNode(true);
    const originals=[root,...root.querySelectorAll('*')], clones=[copy,...copy.querySelectorAll('*')];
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
          if (!image.src.startsWith('data:image/png;')) throw Error('Empty canvas');
          image.style.cssText=target.style.cssText; image.alt=source.getAttribute('aria-label') || 'Artifact graphic';
          if (target===copy) copy=image; else target.replaceWith(image);
        } catch (_) {
          errors.push('An artifact canvas could not be frozen.');
          const warning=doc.createElement('span'); warning.setAttribute('data-cp-missing-image','');
          warning.textContent='[Canvas image could not be captured]';
          if(target===copy)copy=warning;else target.replaceWith(warning);
        }
      } else if (source.localName==='img') {
        target.src=staticImageSource(source); target.removeAttribute('srcset'); target.removeAttribute('sizes');
        target.loading='eager'; target.decoding='sync';
        if (!source.complete || !source.naturalWidth) errors.push('An artifact image did not load.');
        else if (/^blob:/i.test(target.src)) errors.push('An artifact image could not be embedded before its temporary frame closed.');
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
    const wrapper=doc.createElement('div');
    if(copy.matches('body,html')) {
      wrapper.style.cssText=copy.style.cssText;
      while(copy.firstChild) wrapper.append(copy.firstChild);
    } else {
      wrapper.style.cssText='display:block;max-width:100%;overflow:visible';
      wrapper.append(copy);
    }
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
      if(config.pixels) {
        send({ok:true,ready:true,height:Math.max(1,Math.ceil(document.body.getBoundingClientRect().height)),errors});
      } else {
        const snapshot=takeSnapshot(document);
        send({ok:true,html:snapshot.html,errors:[...errors,...snapshot.errors]});
      }
    } catch(error) {send({ok:false,error:error.message || String(error),errors});}
  }

  function shadowSnapshot(target,html) {
    const root=target.attachShadow({mode:'open'});
    const style=target.ownerDocument.createElement('style');
    style.textContent=':host{display:block;max-width:100%;overflow:visible} *{box-sizing:border-box} img,svg{max-width:100%;height:auto} pre{white-space:pre-wrap;overflow-wrap:anywhere} @media print{*{animation:none!important;transition:none!important} p,li{orphans:2;widows:2} h1,h2,h3{break-after:avoid} tr{break-inside:avoid}}';
    root.append(style,sanitizeSnapshot(html,target.ownerDocument));
    return root;
  }

  function sandboxHTML(artifact,cfg,token,pixels=false) {
    const nonce=[...document.querySelectorAll('script[nonce]')].map(script=>script.nonce).find(Boolean) || '';
    const config={token,source:artifact.content,kind:artifact.kind,libraries:cfg.artifactLibraries,
      scripts:cfg.artifactScripts,light:cfg.light,wait:cfg.artifactWait,settle:cfg.artifactSettle,nonce,pixels};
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
    boot.textContent=`{const staticImageSource=(${staticImageSource.toString()});(${artifactSandbox.toString()})(${js(config)},${snapshotDocument.toString()});}`;
    parsed.body.append(boot);
    if(nonce) parsed.querySelectorAll('script,style').forEach(element=>element.setAttribute('nonce',nonce));
    return '<!doctype html>\n'+parsed.documentElement.outerHTML;
  }

  function renderSandbox(artifact,target,cfg,signal,pixels=null) {
    const doc=pixels?document:target.ownerDocument, view=doc.defaultView;
    return new Promise(resolve=>{
      const frame=doc.createElement('iframe');
      frame.setAttribute('sandbox','allow-scripts');
      frame.style.cssText=`position:fixed;left:-100000px;top:0;width:${Math.max(280,Math.round(target.getBoundingClientRect().width || 740))}px;height:900px;border:0`;
      const token=[...crypto.getRandomValues(new Uint32Array(4))].map(x=>x.toString(16)).join('-');
      let done=false;
      const finish=result=>{if(done)return;done=true;clearTimeout(timer);view.removeEventListener('message',receive);signal.removeEventListener('abort',abort);frame.remove();resolve(result)};
      const abort=()=>finish({ok:false,error:'Export canceled.',errors:[]});
      let receiving=false;
      const receive=async event=>{
        if(done || receiving)return;
        if(event.source!==frame.contentWindow || event.data?.type!=='claude-pdf-artifact' || event.data.token!==token) return;
        if(pixels && event.data.ok && event.data.ready===true) {
          receiving=true;
          try {
            if(Number.isFinite(event.data.height) && event.data.height>0)frame.style.height=`${Math.ceil(event.data.height)}px`;
            const shot=await pixels.captureElement(frame,artifact.title);
            if(done)return;
            target.append(pixelFigure(target.ownerDocument,shot));
            finish({ok:true,errors:Array.isArray(event.data.errors)?event.data.errors.map(String):[]});
          } catch(error) {finish({ok:false,error:error.message || String(error),errors:[]})}
        } else if(event.data.ok && typeof event.data.html==='string' && event.data.html.length<50000000) {
          try {shadowSnapshot(target,event.data.html);finish({ok:true,errors:Array.isArray(event.data.errors)?event.data.errors.map(String):[]});}
          catch(error){finish({ok:false,error:error.message,errors:[]})}
        } else finish({ok:false,error:typeof event.data.error==='string'?event.data.error:'The artifact renderer returned an invalid snapshot.',errors:[]});
      };
      view.addEventListener('message',receive);
      signal.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(()=>finish({ok:false,error:'Artifact rendering timed out.',errors:[]}),cfg.artifactWait);
      frame.srcdoc=sandboxHTML(artifact,cfg,token,!!pixels); doc.body.append(frame);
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

  function collectLiveWidgets(model,cfg) {
    if(!cfg.captureArtifacts || !cfg.preserveWidgetState || cfg.artifactMode==='source' || !model?.branchComplete) return [];
    const candidates=(model.latest || []).filter(artifact=>!artifact.partial &&
      (artifact.widget || (artifact.visualization && artifact.kind==='html')));
    const frames=[...document.querySelectorAll('iframe')].filter(frame=>visualizationFrameTitle(frame)!==null && visible(frame));
    const normalize=value=>String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
    const used=new Set(), widgets=[];
    for(const frame of frames) {
      const title=visualizationFrameTitle(frame), owner=frame.closest(ROW), id=owner && messageId(owner), index=owner && rowIndex(owner);
      const ownerId=id || (NUM(index) ? Core.idOf(model.messages[index] || {}) : '');
      const eligible=candidates.filter(artifact=>!used.has(artifact.id) && (!id || artifact.messageId===id));
      const owned=ownerId ? eligible.filter(artifact=>artifact.messageId===ownerId) : [];
      let matches=(owned.length ? owned : eligible).filter(artifact=>title && normalize(artifact.title)===normalize(title));
      if(matches.length!==1 && owned.length===1)matches=owned;
      if(matches.length!==1 && eligible.length===1 && frames.length===1)matches=eligible;
      if(matches.length!==1) continue;
      const artifact=matches[0], rect=frame.getBoundingClientRect();
      if(rect.width<=0 || rect.height<=0)continue;
      used.add(artifact.id);
      widgets.push({key:`live-widget-${widgets.length}`,artifactId:artifact.id,version:artifact.version,title:artifact.title,
        frame,window:frame.contentWindow});
    }
    return widgets;
  }

  function printableDimensions(doc,cfg) {
    const sizes={A3:[297,420],A4:[210,297],A5:[148,210],Letter:[215.9,279.4],Legal:[215.9,355.6]};
    let [width,height]=sizes[cfg.page];if(cfg.landscape)[width,height]=[height,width];
    const probe=doc.createElement('div');
    probe.style.cssText=`position:absolute;visibility:hidden;box-sizing:border-box;width:${width}mm;height:${height}mm;padding:${cfg.margin};border:0`;
    doc.body.append(probe);
    const style=doc.defaultView.getComputedStyle(probe), rect=probe.getBoundingClientRect();
    const dimensions={width:rect.width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),
      height:rect.height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)};
    probe.remove();
    if(!(dimensions.width>0 && dimensions.height>0))throw Error('The configured margins leave no printable area for the widget.');
    return dimensions;
  }

  function prepareLiveWidgetPrint(out,main,widgets,cfg,onRestore) {
    if(typeof document.body.moveBefore!=='function') throw Error('This browser cannot preserve a live widget frame while preparing its print layout.');
    if(document.querySelector('[data-cp-native-print-root]')) throw Error('Finish the current print operation or restore the conversation before printing again.');
    for(const widget of widgets) {
      if(!widget.frame.isConnected || widget.frame.ownerDocument!==document || widget.frame.contentWindow!==widget.window) {
        throw Error('An interactive widget was unloaded. Re-export from the conversation to capture its current state.');
      }
    }
    const token=[...crypto.getRandomValues(new Uint32Array(2))].map(n=>n.toString(16)).join('-');
    const root=document.createElement('section');root.id=`cp-live-print-${token}`;root.setAttribute('data-cp-native-print-root','');
    const dimensions=printableDimensions(document,cfg), originalParent=main.parentNode;
    const marker=out.document.createComment('Claude PDF preview position');originalParent.insertBefore(marker,main);
    const moved=[], previousSheets=[...document.adoptedStyleSheets];
    const previousRestore=window.restoreClaudePDF;
    let sheet=null, fallbackStyle=null, restored=false;
    const control=document.createElement('button');control.type='button';control.textContent='Restore conversation';
    control.setAttribute('data-cp-restore-print','');
    const restore=()=>{
      if(restored)return;restored=true;
      window.removeEventListener('afterprint',restore);
      for(const item of moved.reverse()) {
        const destination=item.placeholder.parentElement?.isConnected ? item.placeholder.parentElement : document.body;
        try {
          destination.moveBefore(item.widget.frame,item.placeholder.parentElement===destination?item.placeholder:null);
          if(item.style===null)item.widget.frame.removeAttribute('style');else item.widget.frame.setAttribute('style',item.style);
        } catch(error) {console.error('[Claude PDF] Could not restore a live widget:',error)}
        item.placeholder.remove();
      }
      if(!out.closed && marker.parentNode) marker.parentNode.insertBefore(out.document.adoptNode(main),marker);
      marker.remove();root.remove();control.remove();fallbackStyle?.remove();
      if(sheet) document.adoptedStyleSheets=[...document.adoptedStyleSheets].filter(candidate=>candidate!==sheet);
      if(window.restoreClaudePDF===restore) {
        if(previousRestore)window.restoreClaudePDF=previousRestore;else delete window.restoreClaudePDF;
      }
      onRestore?.();
    };
    try {
      const styling=`@media print{${css(cfg)}}\n#${root.id}{position:absolute!important;left:-100000px!important;top:0!important;width:${dimensions.width}px!important;visibility:visible!important;pointer-events:none!important;z-index:-1!important}\n`+
        `[data-cp-restore-print]{position:fixed!important;top:12px!important;right:12px!important;z-index:2147483647!important;padding:10px!important}\n`+
        `@media print{body>:not(#${root.id}){position:fixed!important;left:0!important;top:0!important;width:${innerWidth}px!important;height:${innerHeight}px!important;visibility:hidden!important;pointer-events:none!important}`+
        `body>:not(#${root.id}) *{visibility:hidden!important}`+
        `html,body{display:block!important}#${root.id}{display:block!important;position:static!important;left:auto!important;top:auto!important;width:auto!important;height:auto!important;max-height:none!important;overflow:visible!important;z-index:auto!important;pointer-events:auto!important}`+
        `[data-cp-restore-print]{display:none!important}.cp-live-widget-slot{break-inside:avoid!important;page-break-inside:avoid!important}}`;
      try {sheet=new CSSStyleSheet();sheet.replaceSync(styling);document.adoptedStyleSheets=[...previousSheets,sheet];}
      catch (_) {
        fallbackStyle=document.createElement('style');const nonce=[...document.scripts].find(script=>script.nonce)?.nonce;
        if(nonce)fallbackStyle.nonce=nonce;fallbackStyle.textContent=styling;document.head.append(fallbackStyle);
      }
      root.append(document.adoptNode(main));document.body.append(root,control);
      for(const widget of widgets) {
        const slot=main.querySelector(`[data-cp-live-widget="${widget.key}"]`);
        if(!slot)continue;
        const rect=widget.frame.getBoundingClientRect(), style=widget.frame.getAttribute('style');
        if(rect.width<=0 || rect.height<=0)throw Error('An interactive widget is no longer visible. Re-export from the conversation.');
        const placeholder=document.createElement('div');placeholder.setAttribute('data-cp-widget-position',widget.key);
        placeholder.style.cssText=`width:${rect.width}px;height:${rect.height}px;flex:none`;
        widget.frame.parentElement.insertBefore(placeholder,widget.frame);
        const scale=Math.min(1,dimensions.width/rect.width,Math.max(100,dimensions.height-100)/rect.height);
        slot.replaceChildren();slot.style.cssText=`display:block;position:relative;width:${rect.width*scale}px;height:${rect.height*scale}px;max-width:100%;break-inside:avoid`;
        const item={widget,placeholder,style};moved.push(item);
        slot.moveBefore(widget.frame,null);
        for(const [property,value] of Object.entries({position:'absolute',top:'0',left:'0',width:`${rect.width}px`,height:`${rect.height}px`,
          margin:'0',border:'0',display:'block',visibility:'visible',opacity:'1','transform-origin':'top left',transform:`scale(${scale})`})) {
          widget.frame.style.setProperty(property,value,'important');
        }
      }
      if(moved.length!==widgets.length) throw Error('An interactive widget print slot is missing.');
      window.restoreClaudePDF=restore;control.addEventListener('click',restore);window.addEventListener('afterprint',restore,{once:true});
      return {restore,root};
    } catch(error) {restore();throw error;}
  }

  async function renderArtifacts(doc,main,model,cfg,signal,status,liveWidgets=[],pixels=null) {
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
      const live=liveWidgets.find(widget=>widget.artifactId===artifact.id && widget.version===artifact.version);
      const latest=model?.latest.find(item=>item.id===artifact.id);
      const captured=latest?.version===artifact.version?pixels?.findArtifact(artifact):null;
      if(cfg.artifactMode==='source' || artifact.partial) artifactSource(target,artifact);
      else if(captured) {
        target.textContent='Captured image included in the conversation.';
        result.rendered=true;result.snapshotState='captured-widget';result.printMethod='inline-png';
      }
      else if(live && typeof document.body.moveBefore==='function') {
        target.classList.add('cp-live-widget-slot');target.setAttribute('data-cp-live-widget',live.key);
        target.textContent='The current interactive widget state will be included when printing.';
        result.rendered=true;result.snapshotState='current-widget';result.printMethod='native-frame';
      }
      else if(artifact.kind==='markdown') {appendMarkdown(target,artifact.content);result.rendered=true;}
      else if(artifact.kind==='code') {artifactSource(target,artifact);result.rendered=true;}
      else {
        const render=await renderSandbox(artifact,target,cfg,signal,pixels);
        if(pixels && render.ok)result.printMethod='source-png';
        if(artifact.widget)result.snapshotState='source-initial-state';
        result.rendered=render.ok;result.errors.push(...(render.errors || []));
        if(!render.ok) {result.errors.push(render.error);artifactSource(target,artifact)}
        if(!render.ok || result.errors.length) result.complete=false;
      }
      if(live && typeof document.body.moveBefore!=='function') {
        result.complete=false;result.errors.push('The browser cannot preserve the current widget state. This source preview starts from its initial state.');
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
        !/^\s*(?:visuali[sz]e|show_widget)\b/i.test(frame.title)) return null;
      return frame.title.replace(/^\s*(?:visuali[sz]e(?:\s*[·:]\s*show_widget)?|show_widget)\s*:?\s*/i,'').trim();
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
      } else if(panel.textContent.trim() || panel.querySelector('img,canvas,svg,picture')) {
        const snapshot=snapshotDocument(document,panel), content=doc.createElement('div');
        shadowSnapshot(content,snapshot.html);section.append(content);problems.push(...snapshot.errors);
      }
      main.append(section);
    }
    return problems;
  }

  function imageElements(root) {
    const result=[...(root.matches?.('img') ? [root] : []),...root.querySelectorAll('img')];
    for(const element of [root,...root.querySelectorAll('*')]) if(element.shadowRoot) result.push(...imageElements(element.shadowRoot));
    return result;
  }

  async function settleImages(main,cfg,signal) {
    const images=imageElements(main);
    await new Promise(resolve=>{
      const pending=new Set(), listeners=[];
      const finish=()=>{
        clearTimeout(timer);signal.removeEventListener('abort',finish);
        for(const [image,done] of listeners) {
          image.removeEventListener('load',done);image.removeEventListener('error',done);
        }
        resolve();
      };
      const timer=setTimeout(finish,cfg.imageWait);
      signal.addEventListener('abort',finish,{once:true});
      for(const image of images) {
        image.loading='eager';
        if(image.complete)continue;
        pending.add(image);
        const done=()=>{pending.delete(image);if(!pending.size)finish()};
        listeners.push([image,done]);image.addEventListener('load',done,{once:true});image.addEventListener('error',done,{once:true});
      }
      if(!pending.size || signal.aborted)finish();
    });
    return {failed:images.filter(image=>image.complete && !image.naturalWidth).length,
      pending:images.filter(image=>!image.complete).length};
  }

  // Real tab pixels. DOM serialization cannot read opaque or cross-origin
  // frames; getDisplayMedia obtains those pixels through the browser's picker.
  function pixelCrop(rect, viewportWidth, viewportHeight, frameWidth, frameHeight) {
    const values=[rect.left,rect.top,rect.width,rect.height,viewportWidth,viewportHeight,frameWidth,frameHeight];
    if(!values.every(Number.isFinite) || values.some((n,i)=>i>=2 && n<=0)) throw Error('Invalid capture dimensions.');
    if(rect.left < -1 || rect.top < -1 || rect.left+rect.width > viewportWidth+1 || rect.top+rect.height > viewportHeight+1) {
      throw Error('The visual element did not fit in the captured viewport.');
    }
    const scaleX=frameWidth/viewportWidth, scaleY=frameHeight/viewportHeight;
    const x=Math.max(0,Math.floor(rect.left*scaleX)), y=Math.max(0,Math.floor(rect.top*scaleY));
    const right=Math.min(frameWidth,Math.ceil((rect.left+rect.width)*scaleX));
    const bottom=Math.min(frameHeight,Math.ceil((rect.top+rect.height)*scaleY));
    if(right<=x || bottom<=y)throw Error('The visual element has no capturable pixels.');
    return {x,y,width:right-x,height:bottom-y};
  }

  function pixelFigure(doc, shot) {
    const figure=doc.createElement('figure');figure.className='cp-pixel-figure';
    if(!shot.ok) {
      figure.setAttribute('data-cp-missing-image','');
      figure.classList.add('cp-warning','cp-persistent-warning');
      figure.textContent=`[Capture unavailable: ${shot.title || 'visual element'}] ${shot.error}`;
      return figure;
    }
    const image=doc.createElement('img');image.className='cp-pixel-snapshot';
    image.src=shot.png;image.alt=shot.title || 'Captured interactive element';
    image.width=shot.width;image.height=shot.height;image.loading='eager';image.decoding='sync';
    const caption=doc.createElement('figcaption');caption.textContent=shot.title || 'Interactive element — static capture';
    figure.append(image,caption);return figure;
  }

  async function startPixelCapture(out,progressRoot,cfg,signal,status) {
    if(!out.navigator?.mediaDevices?.getDisplayMedia) {
      throw Error('Tab capture is unavailable in this browser. Use Chrome/Edge on HTTPS, or set capturePixels:false for DOM-only export.');
    }
    const video=document.createElement('video');video.muted=true;video.playsInline=true;
    const shots=new Map(), orphanKeys=new WeakMap();let orphanIndex=0, closed=false;
    let stream=null, track=null;
    const close=()=>{
      if(closed)return;closed=true;
      signal.removeEventListener('abort',close);
      for(const item of stream?.getTracks() || [])item.stop();
      video.srcObject=null;video.remove();
    };
    signal.addEventListener('abort',close,{once:true});
    const gate=out.document.createElement('div');
    const explanation=out.document.createElement('p');
    explanation.textContent='Select the original Claude chat tab, not this preview. Keep it open while scanning. Captures stay local.';
    const button=out.document.createElement('button');button.type='button';
    button.setAttribute('data-cp-capture-start','');button.textContent='Select Claude tab';
    const errorText=out.document.createElement('p');errorText.style.color='#9b1c1c';
    gate.append(explanation,button,errorText);progressRoot.append(gate);
    status('Click "Select Claude tab" to start.','capture');
    try {
      await new Promise((resolve,reject)=>{
        let finished=false;
        const abort=()=>{if(finished)return;finished=true;gate.remove();signal.removeEventListener('abort',abort);reject(Error('Export canceled.'))};
        signal.addEventListener('abort',abort,{once:true});
        button.addEventListener('click',async()=>{
          if(finished || button.disabled)return;
          button.disabled=true;errorText.textContent='';
          let selected=null;
          try {
            // Call before awaiting to retain the click's user activation.
            selected=await out.navigator.mediaDevices.getDisplayMedia({
              video:{displaySurface:'browser',width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:8,max:15}},
              audio:false,preferCurrentTab:false,selfBrowserSurface:'exclude',
              surfaceSwitching:'exclude',monitorTypeSurfaces:'exclude'
            });
            if(finished || signal.aborted || closed) {selected.getTracks().forEach(item=>item.stop());return;}
            const selectedTrack=selected.getVideoTracks()[0];
            if(!selectedTrack)throw Error('No video track was returned.');
            const surface=selectedTrack.getSettings?.().displaySurface;
            if(surface && surface!=='browser')throw Error('Choose a browser tab, not a screen or window.');
            stream=selected;track=selectedTrack;video.srcObject=stream;
            await video.play();
            if(finished || signal.aborted || closed) {selected.getTracks().forEach(item=>item.stop());return;}
            finished=true;signal.removeEventListener('abort',abort);gate.remove();resolve();
          } catch(error) {
            for(const item of selected?.getTracks() || [])item.stop();
            stream=null;track=null;video.srcObject=null;
            if(finished || signal.aborted || closed)return;
            errorText.textContent='Capture failed: '+(error.message || error)+' Retry or cancel.';
            button.disabled=false;
          }
        });
        if(signal.aborted)abort();
      });
    } catch(error) {close();throw error;}

    const assertLive=()=>{
      if(closed || signal.aborted || out.closed)throw Error('Export canceled.');
      if(track.readyState==='ended')throw Error('Tab capture ended before scanning finished.');
    };
    const captureElement=async(element,title='Interactive element')=>{
      assertLive();
      if(element.ownerDocument!==document || !element.isConnected)throw Error('The visual element was unloaded before capture.');
      const rect=element.getBoundingClientRect();
      if(rect.width<2 || rect.height<2)throw Error('The visual element has no visible area.');
      if(innerWidth<160 || innerHeight<160)throw Error('Enlarge Claude or undock DevTools before capturing.');
      if(element.localName==='iframe' && typeof document.body.moveBefore!=='function') {
        throw Error('This browser lacks Element.moveBefore; it cannot move a live iframe without restarting it. Use a recent Chrome/Edge.');
      }
      const originalStyle=element.getAttribute('style'), originalLoading=element.getAttribute('loading');
      const placeholder=document.createElement('div');placeholder.style.cssText=`width:${rect.width}px;height:${rect.height}px;flex:none`;
      const overlay=document.createElement('div');overlay.setAttribute('data-cp-pixel-overlay','');
      overlay.style.cssText='all:initial!important;display:block!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;background:#fff!important;overflow:hidden!important;z-index:2147483647!important;pointer-events:none!important;visibility:visible!important;opacity:1!important;';
      const marker=document.createElement('canvas');marker.width=32;marker.height=8;
      marker.setAttribute('data-cp-capture-marker','');
      marker.style.cssText='all:initial!important;display:block!important;position:absolute!important;left:4px!important;top:4px!important;width:32px!important;height:8px!important;opacity:1!important;visibility:visible!important;';
      const palette=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>32+Math.round(n*191/255));
      const markerContext=marker.getContext('2d');
      for(let n=0;n<4;n++) {markerContext.fillStyle=`rgb(${palette.slice(n*3,n*3+3).join(',')})`;markerContext.fillRect(n*8,0,8,8);}
      const note=document.createElement('div');note.textContent='Capturing: '+title;
      note.style.cssText='position:absolute;left:12px;bottom:8px;font:12px Arial;color:#333;';
      const stage=document.createElement('div');stage.setAttribute('data-cp-capture-stage','');
      const scale=Math.min(1,(innerWidth-48)/rect.width,(innerHeight-64)/rect.height);
      stage.style.cssText=`position:absolute!important;left:${(innerWidth-rect.width*scale)/2}px!important;top:${(innerHeight-rect.height*scale)/2}px!important;width:${rect.width}px!important;height:${rect.height}px!important;transform:scale(${scale})!important;transform-origin:top left!important;overflow:visible!important;`;
      overlay.append(marker,stage,note);document.body.append(overlay);
      element.parentNode.insertBefore(placeholder,element);
      let moved=false;
      try {
        if(typeof stage.moveBefore==='function')stage.moveBefore(element,null);else stage.append(element);
        moved=true;
        for(const [property,value] of Object.entries({position:'static',inset:'auto',margin:'0',width:`${rect.width}px`,height:`${rect.height}px`,
          'min-width':'0','min-height':'0','max-width':'none','max-height':'none',display:'block',visibility:'visible',opacity:'1',transform:'none',flex:'none'})) {
          element.style.setProperty(property,value,'important');
        }
        if(element.localName==='iframe')element.setAttribute('loading','eager');
        await tick();await delay(cfg.pixelSettle);assertLive();
        const full=document.createElement('canvas'), deadline=Date.now()+Math.max(1800,cfg.pixelSettle);
        let matched=false;
        do {
          assertLive();
          if(video.videoWidth>0 && video.videoHeight>0) {
            full.width=video.videoWidth;full.height=video.videoHeight;
            const context=full.getContext('2d');context.drawImage(video,0,0);
            const box=marker.getBoundingClientRect(), rx=full.width/innerWidth, ry=full.height/innerHeight;
            matched=true;
            for(let n=0;n<4;n++) {
              const x=Math.floor((box.left+(n+.5)*box.width/4)*rx), y=Math.floor((box.top+box.height/2)*ry);
              if(x<0 || y<0 || x>=full.width || y>=full.height) {matched=false;break;}
              const actual=context.getImageData(x,y,1,1).data;
              if(palette.slice(n*3,n*3+3).some((expected,i)=>Math.abs(actual[i]-expected)>45)) {matched=false;break;}
            }
            if(matched)break;
          }
          await delay(120);
        } while(Date.now()<deadline);
        if(!matched)throw Error('Wrong tab or stale frame. Restart and select the Claude conversation.');
        const crop=pixelCrop(element.getBoundingClientRect(),innerWidth,innerHeight,full.width,full.height);
        const png=document.createElement('canvas');png.width=crop.width;png.height=crop.height;
        png.getContext('2d').drawImage(full,crop.x,crop.y,crop.width,crop.height,0,0,crop.width,crop.height);
        const data=png.toDataURL('image/png');
        if(!data.startsWith('data:image/png;'))throw Error('The browser could not encode the captured image.');
        return {ok:true,png:data,width:crop.width,height:crop.height,title};
      } finally {
        try { if(moved) {
          const parent=placeholder.parentElement?.isConnected?placeholder.parentElement:document.body;
          try {
            const before=placeholder.parentElement===parent?placeholder:null;
            if(typeof parent.moveBefore==='function')parent.moveBefore(element,before);else parent.insertBefore(element,before);
          } finally {
            if(originalStyle===null)element.removeAttribute('style');else element.setAttribute('style',originalStyle);
            if(originalLoading===null)element.removeAttribute('loading');else element.setAttribute('loading',originalLoading);
          }
        } } finally {placeholder.remove();overlay.remove();}
      }
    };
    const candidates=root=>{
      const selector='iframe,canvas,video,svg,[role="application"],[data-testid="artifact-preview"],[data-testid="artifact-view"]';
      const found=[...(root.matches?.(selector)?[root]:[]),...root.querySelectorAll(selector)].filter(element=>{
        if(!visible(element))return false;
        const r=element.getBoundingClientRect();
        if(r.width<2 || r.height<2)return false;
        return element.localName!=='svg' || (!element.matches('[aria-hidden="true"],[data-cds="Icon"]') && r.width>=80 && r.height>=50);
      });
      return found.filter(element=>!found.some(other=>other!==element && other.contains(element)));
    };
    const clone=async(source,kind,ownerKey='')=>{
      const elements=candidates(source), tagged=[], captured=[];
      const row=source.closest(ROW), index=row && rowIndex(row), id=row && messageId(row);
      try {
        for(let n=0;n<elements.length;n++) {
          assertLive();const element=elements[n];
          const title=element.getAttribute('title') || element.getAttribute('aria-label') || (element.localName==='iframe'?'Interactive artifact':'Interactive graphic');
          const messageKey=id || (NUM(index)?`message-${index}`:ownerKey);
          if(!messageKey && !orphanKeys.has(element))orphanKeys.set(element,`visual-${orphanIndex++}`);
          const key=`${messageKey || orphanKeys.get(element)}:${n}:${element.localName}:${title}:${element.getAttribute('src') || ''}`;
          let shot=shots.get(key);
          if(!shot?.ok) {
            status(`Capturing image ${[...shots.values()].filter(x=>x.ok).length+1}: ${title}`);
            try {
              if([...shots.values()].filter(item=>item.ok).length>=cfg.maxArtifactPreviews)throw Error('Artifact preview limit reached.');
              shot=await captureElement(element,title);
            } catch(error) {if(signal.aborted || closed)throw error;shot={ok:false,title,error:error.message || String(error)};}
            shot={...shot,key,messageId:id || '',messageIndex:NUM(index)?index:null,tag:element.localName};shots.set(key,shot);
          }
          const token=`cp-pixel-${n}`, previous=element.getAttribute('data-cp-pixel-key');
          tagged.push({element,previous});element.setAttribute('data-cp-pixel-key',token);captured.push({token,shot});
        }
        const node=cloneMessage(source,kind);
        for(const {token,shot} of captured) {
          const target=node.getAttribute('data-cp-pixel-key')===token?node:node.querySelector(`[data-cp-pixel-key="${token}"]`);
          if(target===node) {
            const replacement=pixelFigure(node.ownerDocument,shot);replacement.classList.add('cp-pixel-root');
            replacement.removeAttribute('data-cp-pixel-key');
            return {node:replacement,captures:captured.map(x=>x.shot)};
          }
          if(target)target.replaceWith(pixelFigure(node.ownerDocument,shot));
          else {shot.ok=false;shot.error='The visual element could not be placed in its message.';node.append(pixelFigure(node.ownerDocument,shot));}
        }
        node.querySelectorAll('[data-cp-pixel-key]').forEach(element=>element.removeAttribute('data-cp-pixel-key'));
        return {node,captures:captured.map(x=>x.shot)};
      } finally {
        for(const {element,previous} of tagged) {if(previous===null)element.removeAttribute('data-cp-pixel-key');else element.setAttribute('data-cp-pixel-key',previous);}
      }
    };
    const findArtifact=artifact=>{
      const normalize=value=>String(value || '').replace(/^visuali[sz]e\s*:\s*/i,'').normalize('NFKC').toLowerCase().trim();
      const matches=[...shots.values()].filter(shot=>shot.ok &&
        ((artifact.messageId && shot.messageId===artifact.messageId) || normalize(shot.title)===normalize(artifact.title)));
      return matches.length===1?matches[0]:null;
    };
    return {captureElement,clone,findArtifact,close,
      report:()=>[...shots.values()].map(({png,...metadata})=>metadata)};
  }

  async function capturePixelPanels(doc,main,pixels) {
    const selector='[data-testid="artifacts-panel"],[data-testid="artifact-panel"],[data-testid="artifact-view"],[data-testid="artifact-preview"]';
    const candidates=[...document.querySelectorAll(selector)];
    for(const frame of document.querySelectorAll('iframe')) {
      if(!frame.closest(ROW) && visible(frame) && /claude(?:usercontent|mcpcontent)\.com/i.test(frame.src || '')) {
        candidates.push(frame.closest('aside,section,[role="region"]') || frame);
      }
    }
    const panels=[...new Set(candidates)].filter(panel=>visible(panel) && !panel.closest(ROW))
      .filter(panel=>!candidates.some(other=>other!==panel && other.contains(panel)));
    const problems=[];
    for(let n=0;n<panels.length;n++) {
      const captured=await pixels.clone(panels[n],'assistant',`panel-${n}`);
      const section=doc.createElement('section');section.className='cp-artifact-document';
      const heading=doc.createElement('h2');heading.textContent='Artifact panel — static capture';
      section.append(heading,doc.importNode(captured.node,true));main.append(section);
      problems.push(...captured.captures.filter(shot=>!shot.ok).map(shot=>shot.error));
    }
    return problems;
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

  // END GENERATED ARTIFACT SUPPORT

  // Best-effort preservation of already rendered iframe content.
  // Same-origin iframe documents are serialized *after* their JS has rendered.
  // Cross-origin frames require structured-source recovery and are never
  // restarted in the print document. Unrecovered content is reported explicitly.
  function preserveEmbeddedFrames(source, cloned, cfg, allowance) {
    const liveFrames = [...source.querySelectorAll('iframe')];
    const printFrames = [...cloned.querySelectorAll('iframe')];
    let attempted = 0, frozen = 0, unavailable = 0;
    for (let i = 0; i < liveFrames.length && attempted < allowance; i++) {
      const live = liveFrames[i], target = printFrames[i];
      if (!target || !visible(live)) continue;
      target.setAttribute('data-cp-artifact-frame', /claudeusercontent\.com/.test(live.src) || live.closest('[data-testid*="artifact"]') ? 'true' : 'false');
      const visualizationTitle = visualizationFrameTitle(live);
      if (visualizationTitle !== null) {
        target.setAttribute('data-cp-visualization-title', visualizationTitle);
        const owner = source.closest(ROW), id = owner && messageId(owner), index = owner && rowIndex(owner);
        if (id) target.setAttribute('data-cp-message-id', id);
        if (NUM(index)) target.setAttribute('data-cp-message-index', index);
      }
      attempted++;
      if (!cfg.captureArtifacts) continue;
      try {
        const frameDoc = live.contentDocument;
        if (!frameDoc?.documentElement) { unavailable++; target.removeAttribute('src'); target.removeAttribute('srcdoc'); target.setAttribute('sandbox',''); continue; }
        const snapshot = snapshotDocument(frameDoc);
        target.setAttribute('srcdoc', '<!doctype html><html><head></head><body>' + snapshot.html + '</body></html>');
        target.removeAttribute('src');
        target.setAttribute('sandbox', '');
        target.setAttribute('data-cp-frozen', '');
        target.setAttribute('data-cp-errors', JSON.stringify(snapshot.errors));
        frozen++;
      } catch (_) {
        unavailable++;
        target.removeAttribute('src'); target.removeAttribute('srcdoc'); target.setAttribute('sandbox','');
      }
    }
    return { attempted, frozen, unavailable };
  }

  window.printClaudePDF = async function printClaudePDF(options = {}) {
    // Validation happens BEFORE opening the loading tab or scrolling.
    // Never silently replace an invalid parameter with a default.
    let cfg;
    try {
      cfg = validateOptions(options);
    } catch (err) {
      console.error('[Claude PDF] Configuration error:', err.message);
      throw err;
    }
    const conversationPage = location.hostname === 'claude.ai' && /^\/(chat|share)\/[\w-]+(?:\/|$)/.test(location.pathname);
    if (!document.querySelector(LIST) && (cfg.dataSource === 'dom' || !conversationPage)) {
      throw Error('Open a Claude conversation before running this function.');
    }

    // Open the loading tab synchronously to preserve the browser user gesture.
    // Pixel mode starts only from the explicit capture button in this tab.
    const out = window.open('', '_blank');
    if (!out) throw Error('Popup blocked. Allow popups for claude.ai and try again.');
    const doc = out.document;
    let title = safeText(document.querySelector('[data-testid="session-title-split"]')?.textContent)
      .replace(/[\ue000-\uf8ff]/g, '').trim() ||
      document.title.replace(/\s*[-–|]\s*Claude.*$/i, '').trim() || 'Claude conversation';
    doc.open();
    doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Preparing PDF</title></head>' +
      '<body><section id="cp-status"></section><main id="claude-pdf"></main></body></html>');
    doc.close(); doc.title = `${title} - PDF preview`;
    doc.documentElement.lang = 'en';
    // Keep the loading view separate from the printable DOM. An isolated
    // stylesheet prevents Claude's copied CSS from restyling the status table.
    const progressHost = doc.getElementById('cp-status');
    progressHost.style.cssText = 'all:initial;display:block;position:fixed!important;inset:0!important;z-index:2147483647!important;overflow:auto!important;background:white!important;color:black!important;';
    const printProgressStyle = doc.createElement('style');
    printProgressStyle.textContent = '@media print { #cp-status { display:none!important; } }';
    doc.head.append(printProgressStyle);
    const progressRoot = progressHost.attachShadow({mode:'open'});
    progressRoot.innerHTML = `<style>
      :host { color-scheme:light; }
      @media print { :host { display:none!important; } }
      div { margin:20px; font:14px Arial,sans-serif; color:#111; }
      h2 { margin:0 0 12px; font-size:18px; }
      table { border:1px solid #888; width:100%; max-width:760px; border-spacing:2px; background:white; table-layout:fixed; }
      th,td { border:1px solid #aaa; padding:9px 10px; text-align:left; vertical-align:top; overflow-wrap:anywhere; }
      th { width:38%; text-align:center; font-weight:bold; }
      caption { text-align:left; margin-bottom:8px; font-weight:bold; }
      button { font:inherit; margin-top:12px; padding:5px 12px; }
    </style><div><h2>Claude2PDF — Preparing document</h2><table>
      <tbody></tbody></table><button type="button">Cancel</button></div>`;
    const fields = [
      ['title','Conversation'], ['stage','Stage'], ['detail','Current operation'],
      ['elapsed','Elapsed time'], ['eta','Estimated remaining'],
      ['source','Data source / API'], ['messages','Messages captured / expected'],
      ['pass','Capture pass'], ['clicks','Expansion clicks'],
      ['frames','Embedded frames (seen / preserved / unavailable)'],
      ['artifacts','Artifacts (finished / selected)'], ['artifact','Current artifact'],
      ['images','Images (loaded / failed / pending)'], ['styles','Stylesheets / fonts'],
      ['warnings','Diagnostics']
    ];
    const cells = new Map();
    for (const [key,label] of fields) {
      const row=doc.createElement('tr'), head=doc.createElement('th'), value=doc.createElement('td');
      head.scope='row'; head.textContent=label; value.textContent='—';
      row.append(head,value); progressRoot.querySelector('tbody').append(row); cells.set(key,value);
    }
    const setField = (key,value) => {
      const cell=cells.get(key), next=String(value ?? '—');
      if(cell && cell.textContent!==next) cell.textContent=next;
    };
    const started=performance.now();
    let stage='api', stageStarted=started, detail='Reading conversation…';
    let expectedFromApi=0, apiState='Pending', artifactCount=null, artifactDone=0, artifactName='—';
    let imagesState='Not started', stylesState='Not started', diagnostics='—';
    let progressFinished=false, progressFailed=false, captureStartCount=0;
    const phaseLabels={api:'Recovering conversation',capture:'Capturing messages',layout:'Building printable HTML',resources:'Loading stylesheets and fonts',artifacts:'Rendering artifacts',images:'Loading images',finalize:'Final verification',ready:'Ready to print',failed:'Export failed'};
    const phaseHistory=new Map();
    const formatTime=seconds => {
      const n=Math.max(0,Math.ceil(seconds));
      return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');
    };
    const progressETA=now => {
      if(progressFinished) return '00:00:00';
      if(progressFailed) return 'Unavailable';
      const elapsed=(now-stageStarted)/1000;
      const expected=total || expectedFromApi;
      const remaining=(done,count,baseline) => {
        const rate=done>0 ? Math.max(.05,elapsed/done) : baseline;
        return Math.max(0,count-done)*rate;
      };
      const artifactBudget=artifactCount===null ? null : artifactCount*1.5;
      const futureArtifacts=artifactBudget ?? 0;
      let seconds;
      switch(stage) {
        case 'api': return 'Estimating…';
        case 'capture':
          if(!expected || originals.size<=captureStartCount) return 'Estimating…';
          seconds=remaining(originals.size-captureStartCount,Math.max(0,expected-captureStartCount),.5)+futureArtifacts+5;
          break;
        case 'layout': seconds=Math.max(1,originals.size*.015-elapsed)+futureArtifacts+4;break;
        case 'resources': seconds=Math.max(1,Math.min(10,5-elapsed))+futureArtifacts+2;break;
        case 'artifacts':
          if(artifactCount===null) return 'Estimating…';
          seconds=remaining(artifactDone,artifactCount,Math.max(1.5,elapsed))+2;break;
        case 'images': seconds=Math.max(1,Math.min(cfg.imageWait/1000,Math.max(2,cfg.imageWait/1000-elapsed)));break;
        case 'finalize': seconds=1;break;
        default:return 'Estimating…';
      }
      return '~ '+formatTime(seconds);
    };
    const refreshProgress = () => {
      if(out.closed) return;
      const now=performance.now();
      setField('title',title);
      setField('stage',phaseLabels[stage] || stage);
      setField('detail',detail);
      setField('elapsed',formatTime((now-started)/1000));
      setField('eta',progressETA(now));
      setField('source',cfg.dataSource+' / '+apiState);
      setField('messages',originals.size+' / '+(total || expectedFromApi || '?'));
      setField('pass',stage==='api'?'Not started':capturePass+1+' / '+(cfg.retries+1));
      setField('clicks',clicked);
      setField('frames',previews+' / '+frozenArtifacts+' / '+inaccessibleArtifacts);
      setField('artifacts',artifactCount===null?'Unknown':artifactDone+' / '+artifactCount);
      setField('artifact',artifactName);
      if(stage==='images') {
        const imgs=imageElements(doc.getElementById('claude-pdf'));
        const pending=imgs.filter(x=>!x.complete).length;
        const failed=imgs.filter(x=>x.complete&&!x.naturalWidth).length;
        imagesState=(imgs.length-pending-failed)+' / '+failed+' / '+pending;
      }
      setField('images',imagesState);
      setField('styles',stylesState);
      setField('warnings',diagnostics);
    };
    const status = (message,nextStage=stage) => {
      if(nextStage!==stage) {
        phaseHistory.set(stage,performance.now()-stageStarted);
        stage=nextStage;stageStarted=performance.now();
        if(stage==='capture') captureStartCount=originals.size;
      }
      detail=message;
      refreshProgress();
      if(cfg.debug) log(message);
    };
    // Do not focus the original chat during capture: the progress tab remains
    // visible. The original tick() already has a timer fallback for hidden tabs.
    window.__claudePdfLightMode = cfg.light;
    const originals = new Map();
    let total = 0, clicked = 0, previews = 0, frozenArtifacts = 0, inaccessibleArtifacts = 0;
    let reachedBottom = false;
    let cancel = false;
    let apiVerified = false;
    let capturePass = 0, captureError = null;
    const stop = new AbortController();
    const cancelExport = () => { cancel = true; stop.abort(); };
    window.cancelClaudePDF = cancelExport;
    const closedWindowCheck = setInterval(() => { if (out.closed) cancelExport(); }, 200);
    progressRoot.querySelector('button').addEventListener('click',cancelExport);
    const progressTimer=out.setInterval(refreshProgress,1000);
    refreshProgress();
    function assertRunning() {
      if (cancel || out.closed) throw Error('Export canceled.');
    }
    let pixels=null;
    try {
    if(cfg.captureArtifacts && cfg.capturePixels) {
      pixels=await startPixelCapture(out,progressRoot,cfg,stop.signal,status);
      assertRunning();
    }
    status('Recovering conversation data and artifact versions…');
    const api = await readConversation(cfg, stop.signal);
    assertRunning();
    expectedFromApi=api.model?.messages.length || 0;
    apiState=api.model ? 'Recovered' : (cfg.dataSource==='dom'?'Disabled':(api.error || 'Unavailable'));
    artifactCount=cfg.captureArtifacts ? (api.model ? (cfg.artifactVersions==='all' ? api.model.versions.length : api.model.latest.length) : null) : 0;
    const liveWidgets = pixels?[]:collectLiveWidgets(api.model, cfg);
    // Scanning virtualized history can unmount a widget and reset its state.
    // Use the verified API branch while keeping these original frames mounted.
    const preserveMountedWidgets = liveWidgets.length > 0;
    if (typeof api.data?.name === 'string' && !document.querySelector('[data-testid="session-title-split"]')) {
      title = safeText(api.data.name) || title; doc.title = `${title} - Claude`;
    }
    if (cfg.dataSource === 'api' && !api.model) throw Error(api.error);
    status('Collecting and expanding conversation messages…','capture');
    async function expandOne(row) {
      if (!cfg.expand) return { complete: true, remaining: 0 };
      const startKey = rowIndex(row);
      const resolveRow = () => liveRow(startKey, row);
      const attempts = new Map();
      let afterClick = false, previous = null;
      // Re-query after EVERY click. Expanding a parent can replace its children,
      // reveal further levels, or invalidate all previously collected buttons.
      while (true) {
        assertRunning();
        const settled = await settleExpansion(resolveRow, cfg, assertRunning, afterClick);
        const live = resolveRow();
        if (!live) return { complete: false, remaining: 1, reason: 'Message was recycled during expansion' };
        const targets = expandableButtons(live);
        if (!settled) return { complete: false, remaining: Math.max(1, targets.length), reason: 'Message did not finish rendering' };
        // Show-more controls can legitimately take many clicks. Only failed
        // attempts consume retries; newly revealed content resets that count.
        const progress = safeText(live.textContent) + ':' + live.querySelectorAll('*').length;
        if (previous && previous.progress !== progress) attempts.delete(previous.key);
        if (!targets.length) return { complete: true, remaining: 0 };
        if (clicked >= cfg.maxExpansionClicks) {
          return { complete: false, remaining: targets.length, reason: 'Expansion click limit reached' };
        }
        const candidate = targets.find(el => !el.matches(':disabled,[aria-disabled="true"]') &&
          (attempts.get(toggleKey(el)) || 0) <= cfg.expandRetries);
        if (!candidate) return { complete: false, remaining: targets.length, reason: 'Controls stayed closed or disabled after retries' };
        const key = toggleKey(candidate);
        attempts.set(key, (attempts.get(key) || 0) + 1);
        previous = { key, progress };
        status(`Messages ${originals.size}${total ? '/' + total : ''}; ` +
          `expanding message ${NUM(startKey) ? startKey + 1 : '?'}; clicks ${clicked + 1}`);
        try {
          clicked++;
          if (candidate.localName === 'details') candidate.open = true;
          else candidate.click();
        } catch (err) { if (cfg.debug) console.warn('Could not expand:', key, err); }
        afterClick = true;
      }
    }
    async function takeRows() {
      const rows = [...(document.querySelector(LIST)?.querySelectorAll(ROW) || [])];
      // Store renderized rows promptly; virtualizers can recycle them.
      for (const initial of rows) {
        assertRunning();
        const idx = rowIndex(initial);
        const size = rowTotal(initial);
        if (size && size > total) total = size;
        const origin = liveRow(idx, initial);
        if (!origin) continue;
        const src = sourceOf(origin);
        if (!src) continue;
        const key = NUM(idx) ? `i:${idx}` : `u:${origin.getAttribute('data-item-key') || originals.size}`;
        const previous = originals.get(key);
        // Revisit changed or remounted messages. A previous capture is not
        // proof that late-rendered nested controls have already been expanded.
        if (previous?.sourceHTML === origin.outerHTML && previous.imagesReady !== false &&
            !previous.pixelCaptures?.some(shot=>!shot.ok) &&
            (previous.expansion.complete || previous.pass === capturePass)) continue;
        // Read mounted messages even when scrolling is skipped to preserve a
        // widget. Expanding controls in that mode could reset its live state.
        const pending = preserveMountedWidgets && cfg.expand ? expandableButtons(origin).length : 0;
        const expansion = preserveMountedWidgets
          ? {complete:!pending,remaining:pending,reason:pending?'Live widget state was preserved without expanding controls':''}
          : await expandOne(origin);
        let after = liveRow(idx, origin);
        let current = after && sourceOf(after);
        if (!current) continue; // Never overwrite a good capture with a recycled row.
        const images = await settleImages(current.element, cfg, stop.signal);
        assertRunning();
        after = liveRow(idx, after); current = after && sourceOf(after);
        if (!current) continue;
        const pixelCapture=pixels?await pixels.clone(current.element,current.kind,key):null;
        const clone = pixelCapture?pixelCapture.node:cloneMessage(current.element, current.kind);
        assertRunning();
        // Preserve current same-origin artifact DOM without screen capture.
        // Cross-origin artifact sources are rendered separately when available.
        const old = previous?.embedded || { attempted: 0, frozen: 0, unavailable: 0 };
        const remaining = Math.max(0, cfg.maxArtifactPreviews - previews + old.attempted);
        const embedded = pixelCapture
          ? {attempted:pixelCapture.captures.length,frozen:pixelCapture.captures.filter(shot=>shot.ok).length,
            unavailable:pixelCapture.captures.filter(shot=>!shot.ok).length}
          : preserveEmbeddedFrames(current.element, clone, cfg, remaining);
        previews += embedded.attempted - old.attempted;
        frozenArtifacts += embedded.frozen - old.frozen;
        inaccessibleArtifacts += embedded.unavailable - old.unavailable;
        originals.set(key, { idx, kind: current.kind, node: clone, embedded, expansion, messageId: messageId(after),
          sourceHTML: after.outerHTML, pass: capturePass, imagesReady:!images.failed && !images.pending,
          pixelCaptures:pixelCapture?.captures || [] });
      }
      return originals.size;
    }
    function historyComplete() {
      if (apiVerified) return true;
      if (total > 0) {
        if (originals.size < total) return false;
        for (let i = 0; i < total; i++) if (!originals.has(`i:${i}`)) return false;
        return true;
      }
      // Older Claude layouts may not expose aria-setsize. Once a complete
      // top-to-bottom scan finishes, accept a contiguous 0-based row sequence.
      // A skipped beginning or missing intermediate row still fails closed.
      if (!cfg.scan || !reachedBottom || !originals.size) return false;
      for (let i = 0; i < originals.size; i++) if (!originals.has(`i:${i}`)) return false;
      return true;
    }
    const expansionsComplete = () => !cfg.expand || [...originals.values()].every(entry => entry.expansion.complete);
    const complete = () => !captureError && historyComplete() && expansionsComplete();
    const missing = () => {
      const result = [];
      for (let i = 0; i < total; i++) if (!originals.has(`i:${i}`)) result.push(i + 1);
      return result;
    };
    const list = document.querySelector(LIST);
    const scroll = getScroll(list);
    const restore = { top: scroll.scrollTop, behavior: scroll.style.scrollBehavior,
      anchor: scroll.style.overflowAnchor, htmlBehavior: document.documentElement.style.scrollBehavior };
    scroll.style.scrollBehavior = 'auto'; scroll.style.overflowAnchor = 'none';
    document.documentElement.style.scrollBehavior = 'auto';
    try {
      // Capture initially mounted widgets before history scrolling can recycle
      // their frames. Later passes reuse these immutable PNGs by message key.
      if(pixels && cfg.dataSource!=='api')await takeRows();
      if (cfg.scan && cfg.dataSource !== 'api' && !preserveMountedWidgets && document.querySelector(LIST)) {
        for (let pass = 0; pass <= cfg.retries && !complete(); pass++) {
          capturePass = pass;
          assertRunning();
          let current = getScroll(document.querySelector(LIST) || list);
          scrollToY(current, 0);
          await delay(cfg.scrollDelay * 2); await tick();
          // Some Claude virtualizers need additional top-of-list settle time.
          for (let i = 0; i < 4; i++) { await takeRows(); await delay(cfg.scrollDelay); }
          let stagnant = 0;
          for (let step = 0; step < cfg.maxScrollSteps; step++) {
            assertRunning();
            const beforeCount = originals.size;
            await takeRows();
            if (complete()) break;
            current = getScroll(document.querySelector(LIST) || list);
            const limit = Math.max(0, current.scrollHeight - current.clientHeight);
            const before = current.scrollTop;
            const advance = Math.max(125, current.clientHeight * .45);
            if (step % 5 === 0) status(`Messages ${originals.size}${total ? '/' + total : ''}; ` +
              `pass ${pass + 1}/${cfg.retries + 1}; ` +
              `expanded thoughts/steps ${clicked}; artifacts ${previews}`);
            if (before >= limit - 2) {
              await delay(cfg.scrollDelay * 2);
              if (originals.size > beforeCount) { stagnant = 0; continue; }
              if (++stagnant >= 4) { reachedBottom = true; break; }
              continue;
            }
            scrollToY(current, Math.min(limit, before + advance));
            await tick(); await delay(cfg.scrollDelay);
            if (Math.abs(current.scrollTop - before) < 1 && originals.size === beforeCount) stagnant++;
            else stagnant = 0;
            if (stagnant >= 7) break;
          }
        }
      }
      if (cfg.dataSource !== 'api') await takeRows();
    } catch (err) {
      console.error('[Claude PDF] Capture interrupted:', err);
      if (cancel || out.closed) { if (!out.closed) out.close(); return { canceled: true }; }
      captureError = err;
    } finally {
      try {
        scroll.style.scrollBehavior = restore.behavior;
        scroll.style.overflowAnchor = restore.anchor;
        document.documentElement.style.scrollBehavior = restore.htmlBehavior;
        scroll.scrollTop = restore.top;
      } catch (_) {}
    }
    if (out.closed) return { error: 'Window closed' };
    const recovery = mergeConversation(originals, api, cfg, doc, total);
    apiVerified = recovery.verified;
    if (apiVerified) { total = api.model.messages.length; captureError = null; }
    else if (api.model && recovery.reason) { api.error = recovery.reason; api.model = null; }
    if (!originals.size) throw Error('No messages could be recovered.');
    apiState=apiVerified?'Verified':(cfg.dataSource==='dom'?'Disabled':(api.error || 'Not verified'));
    artifactCount=cfg.captureArtifacts ? (api.model ? (cfg.artifactVersions==='all' ? api.model.versions.length : api.model.latest.length) : null) : 0;
    status(`Laying out ${originals.size} messages…`,'layout');
    const base = doc.createElement('base'); base.href = location.href; doc.head.append(base);
    if (cfg.copySiteStyles) {
      for (const el of document.head.querySelectorAll('style,link[rel="stylesheet"]')) {
        const copy = el.cloneNode(true);
        if (copy.tagName === 'LINK') copy.removeAttribute('crossorigin');
        doc.head.append(copy);
      }
    }
    doc.documentElement.className = document.documentElement.className || 'cds-root';
    for (const attribute of ['data-theme','data-density','data-color-version','data-cds-fizzy-lake',
      'data-reply-face','data-font','data-cjk-order','dir']) {
      const v = document.documentElement.getAttribute(attribute);
      if (v != null) doc.documentElement.setAttribute(attribute, v);
    }
    doc.documentElement.style.cssText = document.documentElement.style.cssText;
    doc.documentElement.setAttribute('data-mode', cfg.light ? 'light' : 'dark');
    doc.documentElement.setAttribute('data-theme', 'claude');
    const sheet = css(cfg);
    const style = doc.createElement('style'); style.textContent = sheet; doc.head.append(style);
    try {
      const constructed = new out.CSSStyleSheet(); constructed.replaceSync(sheet);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, constructed];
    } catch (_) {}
    const main = doc.getElementById('claude-pdf');
    main.className = 'cp-chat cds-root text-primary';
    main.setAttribute('data-mode', cfg.light ? 'light' : 'dark');
    const frag = doc.createDocumentFragment();
    if (cfg.title) {
      const h1 = doc.createElement('h1'); h1.className = 'cp-title'; h1.textContent = title; frag.append(h1);
    }
    const ordered = [...originals.values()].sort((a,b) => (a.idx ?? Infinity) - (b.idx ?? Infinity));
    for (const {idx,kind,node} of ordered) {
      const article = doc.createElement('article'); article.className = 'cp-entry';
      article.dataset.role = kind; if (NUM(idx)) article.dataset.index = idx;
      if (cfg.showMessageRoles) {
        const author = doc.createElement('div'); author.className = 'cp-author';
        author.textContent = kind === 'user' ? 'You' : 'Claude';
        article.append(author);
      }
      const content = doc.createElement('div'); content.className = 'cp-body';
      const imported = doc.importNode(node, true);
      if (!cfg.captureArtifacts) imported.querySelectorAll('iframe').forEach(frame => frame.remove());
      content.append(imported);
      article.append(content); frag.append(article);
    }
    main.replaceChildren(frag);
    const gaps = missing();
    let isFull = complete();
    const pendingExpansions = [...originals.values()].filter(entry => !entry.expansion.complete)
      .map(entry => ({ message: NUM(entry.idx) ? entry.idx + 1 : null,
        remaining: entry.expansion.remaining, reason: entry.expansion.reason }));
    const warnings = [];
    let printExport = async () => { out.print(); };
    const showPrintError = error => {
      if (out.closed) return;
      const alert = doc.createElement('aside'); alert.className = 'cp-warning cp-persistent-warning';
      alert.textContent = 'Printing failed: ' + error.message; main.prepend(alert);
      console.error('[Claude PDF]', error);
    };
    if (!historyComplete()) warnings.push(`Conversation not verified: ${originals.size} captured; ` +
      `${total || '?'} expected. Missing messages: ${gaps.slice(0,30).join(', ')}${gaps.length>30?'…':''}.`);
    if (pendingExpansions.length) warnings.push('Some sections could not be fully expanded. ' +
      pendingExpansions.slice(0, 20).map(item => `Message ${item.message ?? '?'}: ${item.reason} (${item.remaining} pending).`).join(' '));
    if (captureError) warnings.push(`Capture interrupted: ${captureError.message || captureError}.`);
    if (warnings.length) {
      const alert = doc.createElement('aside'); alert.className = 'cp-warning';
      alert.append(doc.createTextNode(warnings.join(' ')));
      if (!isFull) {
        const btn = doc.createElement('button'); btn.textContent = 'Print anyway';
        btn.addEventListener('click', () => { void printExport().catch(showPrintError); }); alert.append(btn);
      }
      main.prepend(alert);
    }
    diagnostics=warnings.join(' ') || 'No issues reported yet';
    stylesState='Loading';
    status('Loading CSS and fonts…','resources');
    const timeout = (promise, time) => Promise.race([promise, delay(time)]);
    const sheetLinks = [...doc.querySelectorAll('link[rel="stylesheet"]')];
    const sheetErrors = new Set();
    const sheets = sheetLinks.map(link => new Promise(resolve => {
      try { if (link.sheet) return resolve(); } catch (_) {}
      link.addEventListener('load', resolve, { once: true });
      link.addEventListener('error', () => { sheetErrors.add(link); resolve(); }, { once: true });
    }));
    await timeout(Promise.allSettled(sheets), 5000);
    await timeout(doc.fonts?.ready || Promise.resolve(), 5000);
    const pendingStylesheets = sheetLinks.filter(link => !link.sheet && !sheetErrors.has(link)).length;
    const failedFonts = doc.fonts ? [...doc.fonts].filter(font => font.status === 'error').length : 0;
    assertRunning();
    const frameProblems = cfg.captureArtifacts ? flattenFrames(main, doc, api.model) : [];
    const panelProblems = cfg.captureArtifacts
      ? (pixels?await capturePixelPanels(doc,main,pixels):(!api.model?captureArtifactPanel(doc,main):[])) : [];
    stylesState=sheetErrors.size+' failed / '+pendingStylesheets+' pending stylesheets; '+failedFonts+' failed fonts';
    status('Rendering recovered artifacts…','artifacts');
    const artifactResults = cfg.captureArtifacts
      ? await renderArtifacts(doc, main, api.model, cfg, stop.signal, message=>{
          const match=message.match(/^Preparing artifact (\d+)\/(\d+): (.*)$/);
          if(match) {artifactDone=Number(match[1])-1;artifactCount=Number(match[2]);artifactName=match[3];}
          status(message);
        }, liveWidgets,pixels) : [];
    artifactDone=artifactResults.filter(result=>result.id!==undefined).length;
    artifactName='—';
    assertRunning();
    const layoutRepairs = repairNarrowPrintLayouts(doc, main);
    if (layoutRepairs && cfg.debug) log(`Reflowed ${layoutRepairs} narrow print blocks.`);
    status('Waiting for document images…','images');
    const images = await settleImages(main, cfg, stop.signal);
    assertRunning();
    refreshProgress();
    status('Checking completeness and print layout…','finalize');
    const failedImages = images.failed;
    const pendingImages = images.pending;
    const pixelCaptures=pixels?.report() || [];
    const pixelProblems=pixelCaptures.filter(shot=>!shot.ok).map(shot=>`${shot.title}: ${shot.error}`);
    const inventoryVerified = !cfg.captureArtifacts || cfg.dataSource === 'dom' || apiVerified || (!!pixels && historyComplete());
    const artifactsComplete = !cfg.captureArtifacts || (inventoryVerified &&
      !frameProblems.length && !panelProblems.length && !pixelProblems.length && !api.model?.problems.length &&
      artifactResults.every(result => result.complete));
    const resourcesComplete = !failedImages && !pendingImages &&
      !sheetErrors.size && !pendingStylesheets && !failedFonts &&
      (!doc.fonts || doc.fonts.status === 'loaded') &&
      !main.querySelector('[data-cp-missing-image]') &&
      artifactResults.every(result => !result.errors.length);
    isFull = isFull && artifactsComplete && resourcesComplete;
    const report = {
      schema: 'claude2pdf-report-v1', complete: isFull, messagesComplete: historyComplete(),
      expansionsComplete: expansionsComplete(), artifactsComplete, resourcesComplete,
      artifactCoverage: !cfg.captureArtifacts ? 'omitted' : pixels ? (apiVerified?'api-and-scanned-pixels':'scanned-dom-pixels') : apiVerified ? 'conversation-api' : 'visible-dom',
      inventoryVerified, dataSource: apiVerified ? 'api-and-dom' : 'dom',
      printTarget: artifactResults.some(result => result.printMethod === 'native-frame') ? 'conversation' : 'preview',
      apiError: api.error || '', captured: originals.size, expected: total || null,
      missing: gaps, pendingExpansions, failedImages, pendingImages,
      failedStylesheets: sheetErrors.size, pendingStylesheets, failedFonts,
      artifacts: artifactResults, pixelCaptures, problems: [...frameProblems, ...panelProblems, ...pixelProblems, ...(api.model?.problems || [])],
      options: { ...cfg }
    };
    const problems = [...report.problems];
    if (!inventoryVerified) problems.push('The full artifact inventory could not be verified. ' +
      (api.error || 'The conversation API was unavailable.') +
      ' Use dataSource:"dom" for a deliberately limited visible-DOM export, or allowPartial:true to print this partial export.');
    if (failedImages || pendingImages) problems.push(`${failedImages} images failed; ${pendingImages} images are still loading.`);
    if (!resourcesComplete && !failedImages && !pendingImages) problems.push('Some artifact resources could not be verified.');
    if (artifactResults.some(result => !result.complete)) problems.push('Some artifacts are incomplete; their source and individual diagnostics are included below.');
    if (problems.length) {
      const alert = doc.createElement('aside'); alert.className = 'cp-warning cp-persistent-warning';
      alert.textContent = problems.join(' '); main.prepend(alert);
    }
    const printableWidgets = liveWidgets.filter(widget => artifactResults.some(result =>
      result.id === widget.artifactId && result.version === widget.version && result.printMethod === 'native-frame'));
    let activePrint = null;
    printExport = async () => {
      assertRunning();
      if (!printableWidgets.length) { out.print(); return; }
      if (activePrint) throw Error('Close the print dialog or restore the conversation before printing again.');
      activePrint = prepareLiveWidgetPrint(out, main, printableWidgets, cfg, () => { activePrint = null; });
      const prepared = activePrint;
      try {
        await tick(); assertRunning();
        if (activePrint !== prepared) return; // A manual restoration cancelled preparation.
        if (printableWidgets.some(widget => !widget.frame.isConnected || !prepared.root.contains(widget.frame))) {
          throw Error('An interactive widget was unloaded while preparing its print layout. Re-export from the conversation.');
        }
        window.focus(); window.print();
      } catch (error) { prepared.restore(); throw error; }
    };
    const toolbar = doc.createElement('nav'); toolbar.className = 'cp-toolbar';
    const printButton = doc.createElement('button');
    printButton.textContent = isFull ? 'Print / Save as PDF' : 'Print partial export';
    printButton.addEventListener('click', () => { void printExport().catch(showPrintError); });
    const sourcesButton = doc.createElement('button'); sourcesButton.textContent = 'Download artifact sources (.zip)';
    sourcesButton.disabled = !api.model || (!api.model.latest.length && !api.model.unhandledCommands.length);
    const downloadArtifacts = () => downloadArtifactArchive(out, api.model, report, title);
    sourcesButton.addEventListener('click', downloadArtifacts);
    toolbar.append(printButton, sourcesButton); main.before(toolbar);
    if (printableWidgets.length) {
      const note = doc.createElement('p'); note.className = 'cp-toolbar';
      note.textContent = 'Use Print / Save as PDF above to include the current widget state. Printing opens from the original conversation; the widget returns after the dialog closes.';
      toolbar.after(note);
    }
    diagnostics=[...warnings,...problems].join(' ') || 'No issues reported';
    progressFinished=true;
    status(isFull?'Document ready.':'Partial document ready; review diagnostics.','ready');
    // Retain the summary above the preview, never inside the PDF.
    progressRoot.querySelector('h2').textContent='Claude2PDF — Export summary';
    progressRoot.querySelector('button').remove();
    // Keep the summary on screen, but let the print-only display:none win.
    // An inline all:initial!important also resets display and defeats print CSS.
    progressHost.style.cssText='all:initial;display:block;position:static!important;background:white!important;color:black!important;';
    pixels?.close();
    out.focus();
    log({ ...report, options: undefined, expandedClicks: clicked,
      embeddedFrames: previews, embeddedFramesFrozen: frozenArtifacts, crossOriginFrames: inaccessibleArtifacts });
    if (cfg.printAutomatically && (isFull || cfg.allowPartial)) await printExport().catch(error => { showPrintError(error); throw error; });
    else if (!isFull && cfg.printAutomatically) log('Automatic printing paused: review the completeness report in the new tab.');
    return { window: out, ...report, report, downloadArtifacts,
      expanded: clicked, embeddedFrames: previews,
      embeddedFramesFrozen: frozenArtifacts, crossOriginFrames: inaccessibleArtifacts };
    } catch (error) {
      if (cancel || out.closed) { if (!out.closed) out.close(); return { canceled: true }; }
      if (!out.closed && !progressFinished) {
        progressFailed=true; diagnostics=error.message;
        status('Export failed: ' + error.message,'failed');
        const button=progressRoot.querySelector('button');
        if(button) {button.textContent='Close';button.addEventListener('click',()=>out.close(),{once:true});}
      }
      throw error;
    } finally {
      pixels?.close();
      clearInterval(closedWindowCheck);
      try { out.clearInterval(progressTimer); } catch (_) {}
      stop.abort();
      if (window.cancelClaudePDF === cancelExport) delete window.cancelClaudePDF;
      delete window.__claudePdfLightMode;
    }
  };

  window.printClaudePDF.validate = function (options = {}) {
    try {
      return validateOptions(options);
    } catch (err) {
      console.error('[Claude PDF] Configuration error:', err.message);
      throw err;
    }
  };
  window.printClaudePDF.help = helpOptions;
  window.printClaudePDF.defaults = CONFIG;
  log('Function registered: printClaudePDF({ page:"A4", margin:"5mm", theme:"light" }).');
  log('Help and parameters: printClaudePDF.help().');
})();

























// ---------------------------------------------------------------------------
// USER CONFIGURATION — paste this WHOLE file in the Claude console.
// In the preparation tab, press the capture button and choose the ORIGINAL
// Claude conversation tab. Keep that tab open until scanning finishes.
// ---------------------------------------------------------------------------
printClaudePDF({
  page: "Legal",
  margin: "15mm",
  theme: "light",
  dataSource: "auto",
  scan: true,
  retries: 4,
  expand: true,
  expandDelay: 200,
  expandWait: 230,
  expandRetries: 4,
  captureArtifacts: true,
  capturePixels: true,
  pixelSettle: 500,
  allowPartial: false,
  printAutomatically: true
}).catch(error => console.error("[Claude PDF] Export failed:", error));
