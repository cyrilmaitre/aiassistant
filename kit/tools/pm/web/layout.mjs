// Shared pieces of the pages: texts, escaping, page shell, banner, answer boxes, progress bars.
import { settings } from '../config.mjs';
import { vocab } from '../vocab.mjs';
import { escapeHtml, renderInline, renderMarkdown } from './markdown.mjs';
import { STALE_MS } from './snapshot.mjs';

export const esc = escapeHtml;

/** A text of the page (vocab.json, section "ui"); `{name}` placeholders are replaced. */
export function t(key, vars = {}) {
  const text = vocab.ui[key];
  if (text === undefined) throw new Error(`missing ui text: ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
}

/** Inline markdown of a title (backticks become code), escaped first. */
export const inlineMd = (text) => renderInline(text);

/** Plain text of a title (no markdown marks), for places that cannot hold markup. */
export const plainTitle = (text) => String(text).replace(/`/g, '');

/** Label of a raw value, the raw value kept in a title attribute. */
export function labelled(map, value) {
  return `<span title="${esc(value)}">${esc(map[value] ?? value)}</span>`;
}

export const statusLabel = (status) => vocab.ui.statusLabels[status] ?? status;

export const lotUrl = (id) => `/lot/${encodeURIComponent(id)}`;

const CARD_OF = { people: 'person', teams: 'team', apps: 'app', processes: 'process', sites: 'site', trips: 'trip' };

/** Renders markdown, rewriting links to lot files and cards into links to their pages. */
export function md(snapshot, text) {
  const byFile = new Map((snapshot.repo?.lots ?? []).map((l) => [`${l.fileName}.md`, l.header.id]));
  const resolveLink = (url) => {
    const [path, hash] = url.split('#');
    const card = /(?:^|\/)(people|teams|apps|processes|sites|trips)\/([\w-]+)\.md$/.exec(path);
    if (card) return `/directory/${CARD_OF[card[1]]}/${card[2]}`;
    const id = byFile.get(path.split('/').pop());
    return id ? `${lotUrl(id)}${hash ? `#${hash}` : ''}` : url;
  };
  return renderMarkdown(text, { resolveLink });
}

function bannerState(snapshot, now) {
  const reasons = [];
  if (snapshot.missing) reasons.push(t('bannerMissingRef'));
  if (!snapshot.fetchOk) reasons.push(t('bannerFetchFailed'));
  if (now - snapshot.readAt > STALE_MS) reasons.push(t('bannerStale'));
  const errors = snapshot.problems?.errorCount ?? 0;
  if (errors > 0) reasons.push(t('bannerErrors', { count: errors }));
  return reasons;
}

export function banner(snapshot, now = new Date()) {
  const reasons = bannerState(snapshot, now);
  const time = snapshot.readAt.toTimeString().slice(0, 8);
  return `<header id="banner" class="banner${reasons.length > 0 ? ' red' : ''}" data-read-at="${snapshot.readAt.getTime()}">
<strong>${esc(settings.project)}</strong> ${esc(snapshot.ref)} <code>${esc(snapshot.commit ?? '-')}</code> <span>${t('bannerRead', { time })}</span>
${reasons.map((r) => `<span class="reason">${esc(r)}</span>`).join('')}
<nav><a href="/">${t('navHome')}</a> <a href="/follow-up">${t('navFollowUp')}</a> <a href="/directory">${t('navDirectory')}</a> <a href="/ideas">${t('navIdeas')}</a> <a href="/graph">${t('navGraph')}</a></nav></header>`;
}

function toolbar() {
  return `<div id="toolbar" hidden><span id="draft-count"></span>
<button type="button" id="copy">${t('copy')}</button>
<button type="button" id="clear-applied">${t('clearApplied')}</button>
<button type="button" id="clear-all">${t('clearAll')}</button>
<span id="update-notice" hidden>${t('updateAvailable')} <a href="">${t('reload')}</a></span>
<details id="drafts-panel"><summary>${t('drafts')}</summary><ul id="drafts-list"></ul></details>
<div id="copy-block" hidden><button type="button" id="hide-output">${t('hideOutput')}</button>
<textarea id="copy-output" readonly aria-label="${t('copyOutput')}"></textarea></div></div>`;
}

/** The page shell. `options.pollMs` is the version polling interval of the client script. */
export function page({ title, body, snapshot, options = {}, now = new Date() }) {
  return `<!doctype html>
<html lang="${settings.language}"><head><meta charset="utf-8"><title>${esc(plainTitle(title))} · ${esc(settings.project)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/static/style.css"></head>
<body data-poll-ms="${options.pollMs ?? 15000}">
${banner(snapshot, now)}
<main>${body}</main>
${toolbar()}
<script type="module" src="/static/client.js"></script>
</body></html>`;
}

/** An answer box: choices and/or a fill button, plus a textarea. The client script drives it. */
export function answerBox({ kind, target, fp = null, choices = [], fill = null }) {
  const attrs = `data-kind="${esc(kind)}" data-target="${esc(target ?? '')}" data-fp="${esc(fp ?? '')}"`;
  const buttons = choices.map((c) => `<button type="button" class="choice" data-choice="${esc(c)}">${esc(c)}</button>`).join('');
  const fillButton = fill ? `<button type="button" class="fill" data-fill="${esc(fill)}">${esc(fill)}</button>` : '';
  return `<div class="answer" ${attrs}>${buttons}${fillButton}
<textarea rows="2" placeholder="${t('answerPlaceholder')}" aria-label="${t('answerPlaceholder')}"></textarea>
<span class="draft-state"></span></div>`;
}

/** Done / total of a lot's tasks (cancelled and moved tasks do not count). */
export function progressOf(lot) {
  const counted = lot.tasks.filter((x) => !['-', '>'].includes(x.state));
  const done = counted.filter((x) => x.state === 'x').length;
  return { done, total: counted.length, percent: counted.length === 0 ? 0 : Math.round((done / counted.length) * 100) };
}

export function progressBar(lot) {
  const p = progressOf(lot);
  return `<span class="progress" title="${p.done}/${p.total}"><span class="bar" style="width:${p.percent}%"></span></span> <small>${p.done}/${p.total}</small>`;
}

export function statusBadge(lot) {
  return `<span class="badge st-${esc(lot.header.status)}" title="${esc(lot.header.status)}">${esc(statusLabel(lot.header.status))}</span>`;
}

export function lotLink(lot) {
  return `<a href="${lotUrl(lot.header.id)}">${esc(lot.header.id)}</a>`;
}
