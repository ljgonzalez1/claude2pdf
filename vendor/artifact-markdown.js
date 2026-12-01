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

