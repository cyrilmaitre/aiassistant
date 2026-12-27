// Small markdown renderer: headings, lists, bold, inline code, code blocks, links, tables, strikethrough.
// Everything is HTML-escaped FIRST; the markup is added around the escaped text only.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const SAFE_URL = /^(?!\/\/)(?:https?:\/\/|\/|#|[A-Za-z0-9_.\-/]+(?:#[^\s]*)?$)/;
const UNSAFE_SCHEME = /^\s*(?:javascript|data|vbscript):/i;

/** Maps a link target to a page URL (or null to keep it). Set by the caller to rewrite lot file links. */
function safeHref(rawUrl, resolveLink) {
  const url = rawUrl.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  if (UNSAFE_SCHEME.test(url) || !SAFE_URL.test(url)) return null;
  return escapeHtml(resolveLink?.(url) ?? url);
}

function inline(escaped, resolveLink) {
  const codes = [];
  let text = escaped.replace(/`([^`]+)`/g, (_, code) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    const href = safeHref(url, resolveLink);
    return href === null ? m : `<a href="${href}">${label}</a>`;
  });
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return text.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

function renderTable(rows, ctx) {
  const head = splitRow(rows[0]);
  const body = rows.slice(2).map(splitRow);
  const cells = (list, tag) => list.map((c) => `<${tag}>${ctx.inline(escapeHtml(c))}</${tag}>`).join('');
  return `<table><thead><tr>${cells(head, 'th')}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r, 'td')}</tr>`).join('')}</tbody></table>`;
}

function renderList(items, ctx) {
  const ordered = /^\d+\./.test(items[0].marker);
  const tag = ordered ? 'ol' : 'ul';
  let html = `<${tag}>`;
  let i = 0;
  while (i < items.length) {
    const item = items[i];
    const nested = [];
    i += 1;
    while (i < items.length && items[i].indent > item.indent) { nested.push(items[i]); i += 1; }
    html += `<li>${ctx.inline(escapeHtml(item.text))}${nested.length > 0 ? renderList(nested, ctx) : ''}</li>`;
  }
  return `${html}</${tag}>`;
}

const LIST_ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const isTableStart = (lines, i) => lines[i].trimStart().startsWith('|') && /^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '');

function collect(lines, i, test) {
  const out = [];
  while (i < lines.length && test(lines[i], i)) { out.push(lines[i]); i += 1; }
  return out;
}

/** Renders markdown text to HTML. `options.resolveLink(url)` may rewrite link targets. */
export function renderMarkdown(source, options = {}) {
  const lines = String(source).replace(/\u0000/g, '').replace(/\r\n/g, '\n').split('\n');
  const ctx = { inline: (escaped) => inline(escaped, options.resolveLink) };
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)/.exec(line);
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (line.trim() === '') { i += 1; continue; }
    if (fence) {
      const body = collect(lines.slice(i + 1), 0, (l) => !/^\s*(```|~~~)/.test(l));
      out.push(`<pre><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      i += body.length + 2;
    } else if (heading) {
      const level = Math.min(6, heading[1].length + 1);
      out.push(`<h${level}>${ctx.inline(escapeHtml(heading[2]))}</h${level}>`);
      i += 1;
    } else if (isTableStart(lines, i)) {
      const rows = collect(lines, i, (l) => l.trimStart().startsWith('|'));
      out.push(renderTable(rows, ctx));
      i += rows.length;
    } else if (LIST_ITEM.test(line)) {
      const rows = collect(lines, i, (l) => LIST_ITEM.test(l));
      const items = rows.map((r) => { const m = LIST_ITEM.exec(r); return { indent: m[1].length, marker: m[2], text: m[3] }; });
      out.push(renderList(items, ctx));
      i += rows.length;
    } else {
      const para = collect(lines, i, (l) => l.trim() !== '' && !/^\s*(```|~~~|#{1,6}\s)/.test(l) && !LIST_ITEM.test(l));
      out.push(`<p>${para.map((l) => ctx.inline(escapeHtml(l))).join('<br>')}</p>`);
      i += para.length;
    }
  }
  return out.join('\n');
}

/** Renders a one-line text with the inline markdown only (code, bold, links...), escaped first. */
export function renderInline(text, options = {}) {
  return inline(escapeHtml(String(text).replace(/\u0000/g, '')), options.resolveLink);
}
