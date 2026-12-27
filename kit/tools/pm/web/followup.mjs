// The follow-up page: projects, actions, risks and requests, with the late ones in front; and its summary on the home page.
import { fingerprint } from '../answers-format.mjs';
import { localDate } from '../numbering.mjs';
import { allItems, isClosed, isLate, isProposed, selectItems } from '../registers.mjs';
import { vocab } from '../vocab.mjs';
import { personOf } from '../cards.mjs';
import { cardLink, projectCards } from './directory.mjs';
import { answerBox, esc, inlineMd, lotLink, md, page, statusBadge, t } from './layout.mjs';

const words = vocab.registers;
const link = (params, text) => `<a href="/follow-up?${esc(new URLSearchParams(params).toString())}">${esc(text)}</a>`;
const none = () => `<p class="none">${t('none')}</p>`;
const registersOf = (snapshot) => snapshot.repo?.registers ?? { project: [], action: [], risk: [], request: [] };
const projectLink = (snapshot, id) => {
  const project = registersOf(snapshot).project.find((p) => p.id === id);
  return id ? link({ project: id }, project ? `${id} ${project.title}` : id) : '';
};
const dueCell = (item, today) => (item.due ? `<span${isLate(item, today) ? ' class="late"' : ''}>${esc(item.due)}${isLate(item, today) ? ` · ${t('late')}` : ''}</span>` : '');

/** The answer box of an entry: a proposal is accepted or dismissed, the rest is closed, postponed or commented. */
function box(item) {
  const choices = isProposed(item) ? words.choices.proposed : words.choices[item.kind];
  return answerBox({ kind: item.kind, target: item.id, fp: fingerprint(item.sourceText), choices });
}

const titleCell = (snapshot, item) => `<td id="${esc(item.id)}"><details><summary><strong>${esc(item.id)}</strong> ${inlineMd(item.title)}</summary>${md(snapshot, item.text)}${box(item)}</details></td>`;
const ownerCell = (item) => `<td>${item.owner ? link({ owner: item.owner }, item.owner) : ''}</td>`;
const badge = (css, text) => `<span class="badge ${css}">${esc(text)}</span>`;

function table(headers, rows) {
  return rows.length === 0 ? none() : `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function projectRows(snapshot, projects, today) {
  const { action, risk } = registersOf(snapshot);
  const open = (items, id) => items.filter((i) => i.project === id && !isClosed(i) && !isProposed(i));
  return projects.map((p) => {
    const actions = open(action, p.id);
    const late = actions.filter((a) => isLate(a, today)).length;
    const high = open(risk, p.id).filter((r) => r.level === 'high').length;
    return `<tr>${titleCell(snapshot, p)}<td>${badge(`health-${p.health}`, words.healths[p.health] ?? '')}</td><td>${esc(words.statuses.project[p.status] ?? '')}</td>${ownerCell(p)}<td>${dueCell(p, today)}</td>
<td>${link({ project: p.id }, t('actionCount', { n: actions.length }))}${late > 0 ? ` <span class="late">${t('lateCount', { n: late })}</span>` : ''}</td><td>${high > 0 ? `<span class="late">${high}</span>` : '0'}</td></tr>`;
  });
}

const actionRow = (snapshot, today) => (a) => `<tr>${titleCell(snapshot, a)}<td>${esc(words.statuses.action[a.status] ?? '')}</td>${ownerCell(a)}<td>${dueCell(a, today)}</td><td>${projectLink(snapshot, a.project)}</td></tr>`;
const riskRow = (snapshot, today) => (r) => `<tr>${titleCell(snapshot, r)}<td>${badge(`level-${r.level}`, words.levels[r.level] ?? '')}</td><td>${esc(words.statuses.risk[r.status] ?? '')}</td>${ownerCell(r)}<td>${dueCell(r, today)}</td><td>${projectLink(snapshot, r.project)}</td></tr>`;

const requestRow = (snapshot, today) => (r) => `<tr>${titleCell(snapshot, r)}<td>${esc(words.statuses.request[r.status] ?? '')}</td><td>${esc(r.requester ?? '')}</td><td>${dueCell(r, today)}</td><td>${projectLink(snapshot, r.project)}</td></tr>`;

const LEVELS = ['high', 'medium', 'low'];
const byLevel = (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level);

export function renderFollowUp(snapshot, { project = null, owner = null, all = false, options = {}, now = new Date() } = {}) {
  const today = localDate(now);
  const { project: projects, action, risk, request } = registersOf(snapshot);
  const pick = (items) => selectItems(items, { project, owner, all, today });
  const person = personOf(snapshot.repo?.cards ?? [], owner);
  const params = { ...(project && { project }), ...(owner && { owner }) };
  const filters = [project && projectLink(snapshot, project), owner && (person ? cardLink(person) : esc(owner))].filter(Boolean);
  const lots = (snapshot.repo?.lots ?? []).filter((l) => project && l.header.project === project && (all || !['done', 'cancelled'].includes(l.header.status)));
  const [title, status, who, due, projectWord] = ['colTitle', 'colState', 'colOwner', 'colDue', 'colProject'].map((k) => t(k));
  const body = `<h1>${t('followUpTitle')}</h1>
<nav class="filter">${filters.length > 0 ? `${t('filter')} <strong>${filters.join(' · ')}</strong> <a href="/follow-up">${t('all')}</a> ` : ''}${all ? link(params, t('hideClosed')) : link({ ...params, all: '1' }, t('showClosed'))}</nav>
<section id="projects"><h2>${t('projects')}</h2>${table([title, t('colHealth'), status, who, due, t('actions'), t('highRisks')], projectRows(snapshot, pick(projects), today))}</section>
<section id="actions"><h2>${t('actions')}</h2>${table([title, status, who, due, projectWord], pick(action).map(actionRow(snapshot, today)))}
<h3>${t('newAction')}</h3>${answerBox({ kind: 'newAction', target: '', fp: null })}</section>
<section id="risks"><h2>${t('risks')}</h2>${table([title, t('colLevel'), status, who, due, projectWord], pick(risk).sort(byLevel).map(riskRow(snapshot, today)))}</section>
<section id="requests"><h2>${t('requests')}</h2>${table([title, status, t('colRequester'), due, projectWord], pick(request).map(requestRow(snapshot, today)))}</section>
${project ? `<section id="lots"><h2>${t('lots')}</h2>${lots.length === 0 ? none() : `<ul>${lots.map((l) => `<li>${lotLink(l)} ${inlineMd(l.header.title)} ${statusBadge(l)}</li>`).join('')}</ul>`}</section>${projectCards(snapshot, project)}` : ''}`;
  return page({ title: t('followUpTitle'), body, snapshot, options, now });
}

/** On the home page: what an agent proposes, for the PO to accept or dismiss. */
export function proposedItems(snapshot) {
  const items = allItems(registersOf(snapshot)).filter(isProposed);
  if (items.length === 0) return '';
  return `<h3>${t('proposedItems')}</h3><ul>${items.map((i) => `<li class="question"><strong>${esc(i.id)}</strong> ${inlineMd(i.title)} <small>${[esc(i.owner ?? ''), esc(i.due ?? ''), projectLink(snapshot, i.project)].filter(Boolean).join(' · ')}</small>
${md(snapshot, i.text)}${box(i)}</li>`).join('')}</ul>`;
}

/** On the home page: the projects that are not green, the late actions and the high risks. Nothing while there is no entry at all. */
export function followUpBlock(snapshot, now) {
  const { project: projects, action, risk, request } = registersOf(snapshot);
  if (projects.length + action.length + risk.length + request.length === 0) return '';
  const today = localDate(now);
  const pick = (items) => selectItems(items, { today });
  const line = (i, more) => `<li><a href="/follow-up${i.project ? `?project=${esc(i.project)}` : ''}#${esc(i.id)}"><strong>${esc(i.id)}</strong></a> ${inlineMd(i.title)} <small>${more.filter(Boolean).join(' · ')}</small></li>`;
  const list = (items, more) => (items.length === 0 ? none() : `<ul>${items.map((i) => line(i, more(i))).join('')}</ul>`);
  const open = pick(action).filter((a) => !isProposed(a));
  const ready = pick(request).filter((r) => r.status === 'draftReady');
  return `<section id="follow-up"><h2><a href="/follow-up">${t('followUpTitle')}</a></h2>
<p>${t('followUpCount', { projects: pick(projects).length, actions: open.length, risks: pick(risk).filter((r) => !isProposed(r)).length })}</p>
<h3>${t('projectsToWatch')}</h3>${list(pick(projects).filter((p) => p.health !== 'green' || isLate(p, today)), (p) => [badge(`health-${p.health}`, words.healths[p.health] ?? ''), esc(p.owner ?? ''), dueCell(p, today)])}
<h3>${t('lateActions')}</h3>${list(open.filter((a) => isLate(a, today)), (a) => [esc(a.owner ?? ''), dueCell(a, today), projectLink(snapshot, a.project)])}
<h3>${t('highRisks')}</h3>${list(pick(risk).filter((r) => r.level === 'high' && !isProposed(r)), (r) => [esc(r.owner ?? ''), dueCell(r, today), projectLink(snapshot, r.project)])}
${ready.length > 0 ? `<h3>${t('draftsReady')}</h3>${list(ready, (r) => [esc(r.requester ?? ''), dueCell(r, today)])}` : ''}</section>`;
}
