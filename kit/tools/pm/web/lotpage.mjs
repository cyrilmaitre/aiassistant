// The page of one lot or fix.
import { fingerprint } from '../answers-format.mjs';
import { isMergeQuestion, isOpen } from '../rules/questions.mjs';
import { renderStartPrompt } from '../startprompt.mjs';
import { infoLabel, vocab } from '../vocab.mjs';
import { answerBox, esc, inlineMd, labelled, lotLink, lotUrl, md, page, plainTitle, progressBar, statusBadge, t } from './layout.mjs';

function depLinks(snapshot, list) {
  return (Array.isArray(list) ? list : []).map((ref) => {
    const id = ref.split('#')[0];
    return snapshot.byId.has(id) ? `<a href="${lotUrl(id)}">${esc(ref)}</a>` : esc(ref);
  }).join(', ') || '-';
}

function headerBlock(snapshot, lot) {
  const h = lot.header;
  const report = snapshot.merged.get(h.id);
  const branches = (report?.branches ?? []).map((b) => `${esc(b.name)} (${!b.exists ? t('branchMissing') : b.merged ? t('merged') : t('notMerged', { n: b.ahead })})`).join(', ') || '-';
  return `<h1>${esc(h.id)} — ${inlineMd(h.title)}</h1>
<p>${statusBadge(lot)} ${progressBar(lot)} · ${t('poTestLabel')} <code>${labelled(vocab.ui.poTestLabels, h.po_test)}</code> · ${t('ownerLabel')} <code>${esc(h.owner)}</code></p>
<p>${inlineMd(h.summary)}</p>
<dl><dt>${t('branches')}</dt><dd>${branches}</dd><dt>${t('dependsOn')}</dt><dd>${depLinks(snapshot, h.depends_on)}</dd>
<dt>${t('softDependsOn')}</dt><dd>${depLinks(snapshot, h.soft_depends_on)}</dd>${h.waits ? `<dt>${t('waits')}</dt><dd>${esc(h.waits)}</dd>` : ''}</dl>`;
}

function promptBlock(snapshot, lot) {
  const closed = ['done', 'cancelled'].includes(lot.header.status);
  const text = renderStartPrompt(snapshot.startTemplate ?? '', lot);
  return `<section id="start-prompt"><details${closed ? '' : ' open'}><summary>${t('startPrompt')}</summary>
<button type="button" id="copy-prompt">${t('copyPrompt')}</button>
<textarea id="prompt-text" readonly rows="14" aria-label="${t('startPrompt')}">${esc(text)}</textarea></details></section>`;
}

function taskRows(snapshot, lot) {
  const report = snapshot.merged.get(lot.header.id);
  const rows = lot.tasks.map((task) => {
    const main = report?.tasks.find((x) => x.id === task.id)?.inMain ?? '-';
    const questions = lot.questions.filter((q) => q.info.task === task.id).length;
    const info = Object.entries(task.info).map(([k, v]) => `${esc(infoLabel(vocab.taskInfoKeys, k).toLowerCase())} : ${esc(v)}`).join(' · ');
    return `<tr class="task st-${task.state === ' ' ? 'todo' : esc(task.state)}"><td class="state">[${esc(task.state)}]</td><td>${esc(task.id)}</td>
<td><details><summary>${inlineMd(task.title)}</summary>${info ? `<p><small>${info}</small></p>` : ''}${md(snapshot, task.description)}</details></td>
<td title="${esc(main)}">${esc(vocab.ui.inMainLabels[main] ?? main)}</td><td>${questions}</td></tr>`;
  });
  return `<table class="tasks"><thead><tr><th>${t('colState')}</th><th>${t('colId')}</th><th>${t('colTitle')}</th><th>${t('inMain')}</th><th>${t('colQuestions')}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function questionBlock(snapshot, lot, q) {
  const target = `${lot.header.id}#${q.id}`;
  const info = Object.entries(q.info).map(([k, v]) => `${esc(infoLabel(vocab.questionInfoKeys, k).toLowerCase())} : ${esc(v)}`).join(' · ');
  const head = `<strong>${esc(q.id)}</strong> ${inlineMd(q.title)} <small>${info}</small>`;
  const body = `${md(snapshot, q.context)}${q.recommendation ? md(snapshot, q.recommendation) : ''}`;
  if (!isOpen(q)) {
    return `<li id="${esc(q.id)}"><details><summary>${head} — ${t('answered', { date: q.answer.date ?? '' })}</summary>${body}<blockquote>${md(snapshot, q.answer.text)}</blockquote></details></li>`;
  }
  const merge = isMergeQuestion(q);
  const box = answerBox({ kind: merge ? 'merge' : 'question', target, fp: fingerprint(q.sourceText), choices: merge ? [t('mergeGo'), t('mergeNotYet')] : [], fill: merge ? null : t('okRecommendation') });
  return `<li id="${esc(q.id)}" class="question open">${head}${body}${box}</li>`;
}

function questionsBlock(snapshot, lot) {
  if (lot.questions.length === 0) return '';
  const ordered = [...lot.questions.filter(isOpen), ...lot.questions.filter((q) => !isOpen(q))];
  return `<section id="questions"><h2>${t('questions')}</h2><ul>${ordered.map((q) => questionBlock(snapshot, lot, q)).join('')}</ul></section>`;
}

function descriptionSections(snapshot, lot) {
  return lot.sections.filter((s) => !['tasks', 'questions', 'journal'].includes(s.key)).map((s) => {
    const extra = s.key === 'poTry' && lot.header.po_test === 'todo'
      ? answerBox({ kind: 'test', target: lot.header.id, fp: fingerprint(s.text), choices: vocab.ui.testChoices }) : '';
    return `<section><h2>${esc(s.title)}</h2>${md(snapshot, s.text)}${extra}</section>`;
  }).join('');
}

function journalBlock(snapshot, lot) {
  const s = lot.sections.find((x) => x.key === 'journal');
  return s ? `<section id="journal"><details><summary>${esc(s.title)}</summary>${md(snapshot, s.text)}</details></section>` : '';
}

export function renderLot(snapshot, id, { options = {}, now = new Date() } = {}) {
  const lot = snapshot.byId?.get(id);
  if (!lot) return null;
  const body = `${promptBlock(snapshot, lot)}
<p><a href="/">${t('navHome')}</a></p>${headerBlock(snapshot, lot)}
<section id="tasks"><h2>${t('tasks')}</h2>${taskRows(snapshot, lot)}</section>
${questionsBlock(snapshot, lot)}${descriptionSections(snapshot, lot)}${journalBlock(snapshot, lot)}
<section id="remark"><h2>${t('remark')}</h2>${answerBox({ kind: 'remark', target: lot.header.id })}</section>`;
  return page({ title: `${id} — ${plainTitle(lot.header.title)}`, body, snapshot, options, now });
}

export { lotLink };
