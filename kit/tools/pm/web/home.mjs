// The home page.
import { TYPES } from '../config.mjs';
import { vocab } from '../vocab.mjs';
import { isMergeQuestion, isOpen } from '../rules/questions.mjs';
import { fingerprint } from '../answers-format.mjs';
import { isFrameLine, LATEST_REPORTS } from '../reports.mjs';
import { followUpBlock, proposedItems } from './followup.mjs';
import { allIdeas } from './ideaspage.mjs';
import { machinesBlock } from './machines.mjs';
import { answerBox, esc, inlineMd, lotLink, md, page, progressBar, statusBadge, t } from './layout.mjs';

const FILTERS = [...TYPES, 'fix'];

const matches = (lot, type) => !type || lot.header.type === type;
const typeLabel = (lot) => inlineMd(lot.header.title);

function filterBar(type) {
  const links = FILTERS.map((x) => `<a href="/?type=${x}"${x === type ? ' class="current"' : ''}>${x}</a>`);
  return `<nav class="filter">${t('filter')} <a href="/"${type ? '' : ' class="current"'}>${t('all')}</a> ${links.join(' ')}</nav>`;
}

function questionItem(snapshot, lot, q) {
  const kind = isMergeQuestion(q) ? 'merge' : 'question';
  const box = kind === 'merge'
    ? answerBox({ kind, target: `${lot.header.id}#${q.id}`, fp: fingerprint(q.sourceText), choices: [t('mergeGo'), t('mergeNotYet')] })
    : answerBox({ kind, target: `${lot.header.id}#${q.id}`, fp: fingerprint(q.sourceText), fill: t('okRecommendation') });
  return `<li class="question"><strong>${lotLink(lot)}#${esc(q.id)}</strong> ${inlineMd(q.title)}
${md(snapshot, q.context)}${q.recommendation ? md(snapshot, q.recommendation) : ''}${box}</li>`;
}

function waitingLots(snapshot, type) {
  const lots = snapshot.repo.lots.filter((l) => matches(l, type) && !['done', 'cancelled'].includes(l.header.status));
  const rank = (l) => (l.header.status === 'in_progress' ? 0 : 1);
  return lots.sort((a, b) => rank(a) - rank(b));
}

/**
 * The lots and fixes the PO can really try: `po_test: todo` and `done`,
 * or `in_progress` with at least one merge report in <docs>/<reports>/. Newest merge first: the
 * date of the latest report naming the lot, falling back to the `done` date of its file (lots
 * merged before the reports existed have none).
 */
function poTestLots(snapshot, type) {
  const mergeDate = new Map();
  for (const r of snapshot.repo.reports ?? []) {
    if (!r.date) continue;
    for (const id of r.ids) if (!mergeDate.has(id)) mergeDate.set(id, r.date); // reports are newest first
  }
  const mergedAt = (l) => mergeDate.get(l.header.id) ?? (typeof l.header.done === 'string' ? l.header.done : '');
  return snapshot.repo.lots
    .filter((l) => matches(l, type) && l.header.po_test === 'todo'
      && (l.header.status === 'done' || (l.header.status === 'in_progress' && mergeDate.has(l.header.id))))
    .sort((a, b) => mergedAt(b).localeCompare(mergedAt(a)) || a.header.id.localeCompare(b.header.id));
}

function section1(snapshot, type) {
  const lots = waitingLots(snapshot, type);
  const open = (kind) => lots.flatMap((lot) => lot.questions.filter(isOpen)
    .filter((q) => isMergeQuestion(q) === (kind === 'merge')).map((q) => ({ lot, q })));
  const list = (items) => (items.length === 0 ? `<p class="none">${t('none')}</p>` : `<ul>${items.map(({ lot, q }) => questionItem(snapshot, lot, q)).join('')}</ul>`);
  const tests = poTestLots(snapshot, type).map((lot) => {
    const section = lot.sections.find((s) => s.key === 'poTry');
    const fp = section ? fingerprint(section.text) : '';
    const choices = vocab.ui.testChoices;
    return `<li><strong>${lotLink(lot)}</strong> ${typeLabel(lot)}
<details><summary>${t('toTry')}</summary>${section ? md(snapshot, section.text) : ''}</details>
${answerBox({ kind: 'test', target: lot.header.id, fp, choices })}</li>`;
  });
  const ideas = allIdeas(snapshot).filter((i) => i.status?.kind === 'proposed').map((idea) => `<li><strong>#${idea.number}</strong> ${inlineMd(idea.title)}
${md(snapshot, idea.text)}${answerBox({ kind: 'idea', target: String(idea.number), fp: fingerprint(idea.sourceText), choices: vocab.answers.ideaActions })}</li>`);
  return `<section id="waiting"><h2>${t('waiting')}</h2>
<h3>${t('openQuestions')}</h3>${list(open('question'))}
<h3>${t('mergeRequests')}</h3>${list(open('merge'))}
<h3>${t('poTests')}</h3>${tests.length === 0 ? `<p class="none">${t('none')}</p>` : `<ul>${tests.join('')}</ul>`}
${type ? '' : proposedItems(snapshot)}<h3>${t('proposedIdeas')}</h3>${ideas.length === 0 ? `<p class="none">${t('none')}</p>` : `<ul>${ideas.join('')}</ul>`}
<p><a href="/ideas">${t('allIdeasLink', { n: allIdeas(snapshot).length })}</a></p>
<h3>${t('newIdea')}</h3>${answerBox({ kind: 'newIdea', target: '', fp: null })}</section>`;
}

/** The latest merge reports, newest first: date, lot, title, text, and the line of what to try in front. */
function reportsBlock(snapshot, type) {
  const reports = (snapshot.repo.reports ?? [])
    .filter((r) => r.date && (!type || matches(snapshot.byId?.get(r.id) ?? { header: {} }, type)))
    .slice(0, LATEST_REPORTS);
  const item = (r) => {
    const lot = snapshot.byId?.get(r.id);
    const body = r.lines.slice(1).filter((l) => !isFrameLine(l)).join('\n');
    return `<li class="merge-report"><strong>${esc(r.date)}</strong> ${lot ? lotLink(lot) : esc(r.id)} ${inlineMd(r.title.replace(/^\S+ — /, ''))}
<p class="to-try"><strong>${t('reportToTry')}</strong> ${inlineMd(r.toTry ?? '')}</p>
<details><summary>${esc(r.fileName)}${r.merge ? ` · ${esc(r.merge)}` : ''}</summary>${md(snapshot, body)}</details></li>`;
  };
  return `<section id="merge-reports"><h2>${t('mergeReports')}</h2>${listOf(reports, item)}</section>`;
}

function inProgressItem(snapshot, lot) {
  const current = lot.tasks.filter((x) => x.state === '~').map((x) => `${esc(x.id)} ${inlineMd(x.title)}`).join(', ') || t('noCurrentTask');
  const report = snapshot.merged.get(lot.header.id);
  const branches = (report?.branches ?? []).map((b) => `${esc(b.name)}: ${b.merged ? t('merged') : t('notMerged', { n: b.ahead })}`).join('; ');
  const inMain = (report?.tasks ?? []).filter((x) => x.inMain === 'yes').length;
  return `<li>${lotLink(lot)} ${typeLabel(lot)} ${progressBar(lot)}<br><small>${t('currentTask')} ${current} · ${branches} · ${t('inMain')} ${inMain}</small></li>`;
}

function listOf(items, render) {
  return items.length === 0 ? `<p class="none">${t('none')}</p>` : `<ul>${items.map(render).join('')}</ul>`;
}

function reasonText(r) {
  const texts = { on_hold: t('reasonOnHold'), dependency: t('reasonDependency', { ref: r.ref }), blocked_task: t('reasonTask', { task: r.task, text: r.text }) };
  return esc(texts[r.kind]);
}

function sectionsLists(snapshot, type) {
  const plan = snapshot.plan;
  if (!plan) return `<p class="error">${esc(snapshot.planError ?? '')}</p>`;
  const lots = (list) => list.filter((l) => l.kind === 'lot' && matches(l, type));
  const row = (l) => `<li>${lotLink(l)} ${typeLabel(l)} ${statusBadge(l)}</li>`;
  const ready = lots(plan.ready);
  const except = plan.readyExcept.filter((r) => r.lot.kind === 'lot' && matches(r.lot, type));
  const blocked = plan.blocked.filter((b) => b.lot.kind === 'lot' && matches(b.lot, type));
  return `<section id="in-progress"><h2>${t('inProgress')}</h2>${listOf(lots(plan.inProgress), (l) => inProgressItem(snapshot, l))}</section>
<section id="ready"><h2>${t('ready')}</h2>${listOf(ready, row)}
${except.length === 0 ? '' : `<h3>${t('readyExcept')}</h3>${listOf(except, (r) => `<li>${lotLink(r.lot)} ${typeLabel(r.lot)} (${t('readyExceptN', { n: r.openQuestions })})</li>`)}`}</section>
<section id="blocked"><h2>${t('blocked')}</h2>${listOf(blocked, (b) => `<li>${lotLink(b.lot)} ${typeLabel(b.lot)}<br><small>${b.reasons.map(reasonText).join(' · ')}</small></li>`)}</section>
<section id="roadmap"><h2>${t('roadmap')}</h2>${listOf(lots(plan.order), (l) => `<li>${t('column', { n: plan.columnOf.get(l.header.id) })} · ${lotLink(l)} ${typeLabel(l)} ${statusBadge(l)}</li>`)}</section>`;
}

function fixesBlock(snapshot, type) {
  if (type && type !== 'fix') return '';
  const open = snapshot.repo.lots.filter((l) => l.kind === 'fix' && !['done', 'cancelled'].includes(l.header.status));
  return `<section id="fixes"><h2>${t('fixes')}</h2>${listOf(open, (l) => `<li>${lotLink(l)} ${typeLabel(l)} ${statusBadge(l)} ${progressBar(l)}</li>`)}</section>`;
}

function doneBlock(snapshot, type) {
  const done = snapshot.repo.lots.filter((l) => l.kind === 'lot' && matches(l, type) && ['done', 'cancelled'].includes(l.header.status));
  return `<section id="done"><details><summary>${t('done')} (${done.length})</summary>${listOf(done, (l) => `<li>${lotLink(l)} ${typeLabel(l)} ${statusBadge(l)}</li>`)}</details></section>`;
}

function problemsBlock(snapshot) {
  const errors = snapshot.problems.items.filter((p) => p.level === 'ERROR');
  const files = [...new Set(errors.map((p) => p.file))];
  if (files.length === 0) return '';
  const blocks = files.map((file) => `<details open><summary>${esc(file)}</summary><ul>${errors.filter((p) => p.file === file).map((p) => `<li>${esc(`${p.file}:${p.line} ${p.message}`)}</li>`).join('')}</ul>
<pre class="raw">${esc(snapshot.rawFiles.get(file) ?? '')}</pre></details>`);
  return `<section id="errors" class="errors"><h2>${t('errors')}</h2>${blocks.join('')}</section>`;
}

function oldFormatBlock(snapshot) {
  const files = [...snapshot.repo.oldLotFiles, ...snapshot.repo.oldIdeaFiles];
  if (files.length === 0) return '';
  return `<section id="old-format"><details><summary>${t('oldFormat')} (${files.length})</summary><ul>${files.map((f) => `<li><a href="/raw/${esc(f)}">${esc(f)}</a></li>`).join('')}</ul></details></section>`;
}

export function renderHome(snapshot, { type = null, options = {}, now = new Date() } = {}) {
  if (snapshot.missing) return page({ title: t('title'), body: `<p class="error">${t('bannerMissingRef')}</p>`, snapshot, options, now });
  const body = `<h1>${t('title')}</h1>${filterBar(type)}${problemsBlock(snapshot)}${machinesBlock(snapshot, now)}${section1(snapshot, type)}${type ? '' : followUpBlock(snapshot, now)}${reportsBlock(snapshot, type)}${sectionsLists(snapshot, type)}${fixesBlock(snapshot, type)}${doneBlock(snapshot, type)}${oldFormatBlock(snapshot)}`;
  return page({ title: t('title'), body, snapshot, options, now });
}
