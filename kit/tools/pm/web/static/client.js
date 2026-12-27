// Client script of the PO page: drafts of answers (localStorage), the "copy" block, version polling.
import { createBlockFormat, fingerprint } from '/static/answers-format.mjs';

const PREFIX = 'pm-draft|';
const STALE_MS = 10 * 60 * 1000;
const NO_FINGERPRINT = ['newIdea', 'newAction', 'remark'];
const json = async (url) => (await fetch(url, { cache: 'no-store' })).json();
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const keyOf = (d) => `${PREFIX}${[d.kind, d.target, d.fp].join('|')}`;
const entryText = (d) => (d.choice ? (d.text ? `${d.choice}\n${d.text}` : d.choice) : d.text);

function storedDrafts() {
  const out = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key.startsWith(PREFIX)) continue;
    try { out.push({ ...JSON.parse(localStorage.getItem(key)), storageKey: key }); } catch { /* ignore a broken entry */ }
  }
  return out;
}

function boxDraft(box) {
  return { kind: box.dataset.kind, target: box.dataset.target, fp: box.dataset.fp, choice: box.dataset.choice || '', text: $('textarea', box).value };
}

function saveBox(box) {
  const draft = boxDraft(box);
  if (entryText(draft).trim() === '') localStorage.removeItem(keyOf(draft));
  else localStorage.setItem(keyOf(draft), JSON.stringify(draft));
}

function restoreBox(box) {
  const raw = localStorage.getItem(keyOf(boxDraft(box)));
  if (!raw) return;
  const d = JSON.parse(raw);
  $('textarea', box).value = d.text;
  setChoice(box, d.choice);
}

function setChoice(box, choice) {
  box.dataset.choice = choice || '';
  $$('.choice', box).forEach((b) => b.classList.toggle('selected', b.dataset.choice === choice));
}

function classify(draft, targets) {
  if (NO_FINGERPRINT.includes(draft.kind)) return 'active';
  const current = targets.find((t) => t.kind === draft.kind && t.target === draft.target);
  if (!current) return 'unknown';
  if (current.fp !== draft.fp) return 'changed';
  return current.applied ? 'applied' : 'active';
}

function wireBox(box, onChange) {
  const area = $('textarea', box);
  restoreBox(box);
  area.addEventListener('input', () => { saveBox(box); onChange(); });
  $$('.choice', box).forEach((b) => b.addEventListener('click', () => {
    setChoice(box, box.dataset.choice === b.dataset.choice ? '' : b.dataset.choice);
    saveBox(box);
    onChange();
  }));
  $$('.fill', box).forEach((b) => b.addEventListener('click', () => {
    if (area.value.trim() === '') area.value = b.dataset.fill;
    saveBox(box);
    onChange();
  }));
}

function markChangedOnBoxes(targets, ui) {
  for (const box of $$('.answer')) {
    const state = $('.draft-state', box);
    const stale = storedDrafts().filter((d) => d.kind === box.dataset.kind && d.target === box.dataset.target && d.fp !== box.dataset.fp);
    state.textContent = stale.length > 0 ? `${ui.stateChanged} : ${stale.map((d) => entryText(d)).join(' / ')}` : '';
    state.classList.toggle('changed', stale.length > 0);
  }
}

function renderPanel(targets, ui) {
  const list = $('#drafts-list');
  list.textContent = '';
  const drafts = storedDrafts();
  const labels = { active: ui.stateActive, applied: ui.stateApplied, changed: ui.stateChanged, unknown: ui.stateUnknown };
  for (const d of drafts) {
    const state = classify(d, targets);
    const li = document.createElement('li');
    li.className = `draft ${state}`;
    li.textContent = `${ui.draftKinds[d.kind] ?? d.kind} ${d.target} — ${labels[state]} — ${entryText(d).slice(0, 80)}`;
    list.append(li);
  }
  const active = drafts.filter((d) => classify(d, targets) === 'active').length;
  $('#draft-count').textContent = ui.draftCount.replace('{n}', String(active)).replace('{total}', String(drafts.length));
}

const pad = (n) => String(n).padStart(2, '0');
function localStamp(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function buildBlock(format, version, targets) {
  const all = storedDrafts();
  const active = all.filter((d) => classify(d, targets) === 'active' && entryText(d).trim() !== '');
  const entries = active.map((d) => ({ kind: d.kind, target: d.target || null, fingerprint: NO_FINGERPRINT.includes(d.kind) ? null : d.fp, text: entryText(d) }));
  return { text: format.formatBlock({ date: localStamp(), ref: version.ref, commit: version.commit, entries }), count: active.length, excluded: all.length - active.length };
}

async function copyBlock(format, targets, ui) {
  const version = await json('/api/version');
  const { text, count, excluded } = buildBlock(format, version, targets);
  const out = $('#copy-output');
  $('#copy-block').hidden = false;
  out.value = count === 0 ? '' : text;
  out.title = excluded > 0 ? ui.copyExcluded.replace('{n}', String(excluded)) : '';
  if (count > 0) { try { await navigator.clipboard.writeText(text); } catch { /* the textarea is the fallback */ } }
}

function clearDrafts(predicate) {
  for (const d of storedDrafts()) if (predicate(d)) localStorage.removeItem(d.storageKey);
  $$('.answer').forEach((box) => {
    const has = localStorage.getItem(keyOf(boxDraft(box)));
    if (!has) { $('textarea', box).value = ''; setChoice(box, ''); }
  });
}

function typing() {
  return (document.activeElement?.tagName === 'TEXTAREA' && !document.activeElement.readOnly) || $$('.answer textarea').some((a) => a.value.trim() !== '');
}

function watchVersion(initial, ui) {
  const interval = Number(document.body.dataset.pollMs) || 15000;
  let known = initial.sha;
  setInterval(async () => {
    try {
      const v = await json('/api/version');
      $('#banner').classList.toggle('red', !v.fetchOk || v.errors > 0 || Date.now() - v.readAt > STALE_MS);
      if (v.sha === known) return;
      if (typing()) { $('#update-notice').hidden = false; syncToolbar(); return; }
      location.reload();
    } catch { $('#banner').classList.add('red'); }
  }, interval);
  $('#update-notice a').addEventListener('click', (e) => { e.preventDefault(); location.reload(); });
}

// The fixed bar must never hide the end of the page: the body padding follows the bar's real height.
function keepBottomClear() {
  const bar = $('#toolbar');
  const apply = () => { document.body.style.paddingBottom = bar.hidden ? '0' : `${bar.offsetHeight + 8}px`; };
  new ResizeObserver(apply).observe(bar);
  new MutationObserver(apply).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
  apply();
}

// The bar is shown only when there is a draft or an update notice to show.
function syncToolbar() {
  $('#toolbar').hidden = storedDrafts().length === 0 && $('#update-notice').hidden;
}

// Copies the start prompt: the clipboard API, else select() + execCommand.
async function copyPrompt() {
  const area = $('#prompt-text');
  try { await navigator.clipboard.writeText(area.value); } catch { area.select(); document.execCommand('copy'); }
  document.body.dataset.promptCopied = '1';
}

async function main() {
  const [words, targets, version] = await Promise.all([json('/api/words'), json('/api/targets'), json('/api/version')]);
  const ui = words.ui;
  const format = createBlockFormat(words.answers);
  const refresh = () => { renderPanel(targets, ui); markChangedOnBoxes(targets, ui); syncToolbar(); };
  $$('.answer').forEach((box) => wireBox(box, refresh));
  $('#copy-prompt')?.addEventListener('click', copyPrompt);
  $('#copy').addEventListener('click', () => copyBlock(format, targets, ui));
  $('#hide-output').addEventListener('click', () => { $('#copy-block').hidden = true; });
  $('#clear-applied').addEventListener('click', () => { clearDrafts((d) => classify(d, targets) === 'applied'); refresh(); });
  $('#clear-all').addEventListener('click', () => { if (confirm(ui.confirmClearAll)) { clearDrafts(() => true); refresh(); } });
  refresh();
  keepBottomClear();
  watchVersion(version, ui);
  document.body.dataset.ready = '1';
}

main();
export { fingerprint };
