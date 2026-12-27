// The directory: the cards of the people, teams, applications, processes, sites and trips, with a search; and the page of one card.
import { backLinks, CARD_KINDS, findCard, isStale, personOf, selectCards, STALE_DAYS, titleOf } from '../cards.mjs';
import { localDate } from '../numbering.mjs';
import { isDue, processOf } from '../processes.mjs';
import { allItems, isClosed } from '../registers.mjs';
import { nextTrips, peopleOf, siteOf } from '../trips.mjs';
import { vocab } from '../vocab.mjs';
import { esc, inlineMd, md, page, t } from './layout.mjs';

const words = vocab.cards;
const none = () => `<p class="none">${t('none')}</p>`;
const cardsOf = (snapshot) => snapshot.repo?.cards ?? [];
export const cardUrl = (kind, name) => `/directory/${kind}/${encodeURIComponent(name)}`;
export const cardLink = (card) => `<a href="${esc(cardUrl(card.kind, card.name))}">${esc(titleOf(card))}</a>`;

function linkTo(snapshot, kind, name) {
  if (kind === 'project') {
    const project = (snapshot.repo?.registers?.project ?? []).find((p) => p.id === name);
    return `<a href="/follow-up?project=${encodeURIComponent(name)}">${esc(name)}</a>${project ? ` ${inlineMd(project.title)}` : ''}`;
  }
  const card = findCard(cardsOf(snapshot), kind, name);
  return card ? cardLink(card) : esc(name);
}

const free = (value) => (/^https?:\/\/\S+$/.test(value) ? `<a href="${esc(value)}">${esc(value)}</a>` : esc(value));
const spoken = vocab.processes;
/** The words of a process: the mode that really applies, the period, the date with its run in progress. */
const PROCESS_VALUES = {
  approved: () => [],
  mode: (card) => { const p = processOf(card); return [`${esc(spoken.modes[p.mode])}${p.changed ? ` <span class="late">${t('processChanged')}</span>` : ''}`]; },
  every: (card) => (card.data.every ? [esc(spoken.periods[card.data.every] ?? card.data.every)] : []),
  next: (card) => {
    const { open } = processOf(card);
    const text = [card.data.next, open && `${spoken.states.open}${open.note ? ` (${open.note})` : ''}`].filter(Boolean).join(' · ');
    return text ? [`<span${isDue(card, localDate()) ? ' class="late"' : ''}>${esc(text)}</span>`] : [];
  },
};

/** The values of one key, as links when they name something. */
function valuesOf(snapshot, card, key) {
  if (card.kind === 'process' && Object.hasOwn(PROCESS_VALUES, key)) return PROCESS_VALUES[key](card);
  if (card.kind === 'trip' && key === 'status') return [esc(vocab.trips.states[card.data.status] ?? card.data.status ?? '')];
  if (card.kind === 'person' && key === 'site') { const site = siteOf(cardsOf(snapshot), card.data.site); if (site) return [cardLink(site)]; }
  const { one, many } = CARD_KINDS[card.kind];
  const kind = one[key] ?? many[key];
  return [card.data[key] ?? []].flat().filter((v) => v !== '').map((v) => (kind ? linkTo(snapshot, kind, v) : free(v)));
}
const checkedCell = (card, today) => `<span${isStale(card, today) ? ' class="late"' : ''}>${esc(card.data.checked ?? '')}${isStale(card, today) ? ` · ${t('toRecheck')}` : ''}</span>`;

/** The columns of each table: a key of the card, or a link from another card ("person.teams"). */
const COLUMNS = { person: ['role', 'teams', 'reports_to', 'site', 'apps', 'projects'], team: ['lead', 'person.teams', 'apps', 'projects'], app: ['summary', 'team', 'contacts', 'projects'], process: ['mode', 'next', 'every', 'owner', 'apps'], site: ['timezone', 'hours', 'holidays'], trip: ['site', 'start', 'end', 'status', 'people'] };

function table(snapshot, kind, cards, today) {
  if (cards.length === 0) return none();
  const label = (c) => esc(c.includes('.') ? words.back[c] : words.fields[c]);
  const cell = (card, c) => (c.includes('.') ? (backLinks(cardsOf(snapshot), kind, card.name).get(c) ?? []).map(cardLink) : valuesOf(snapshot, card, c)).join(', ');
  return `<table><thead><tr>${[t('colName'), ...COLUMNS[kind].map(label), t('colChecked')].map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${cards.map((card) => `<tr><td><strong>${cardLink(card)}</strong></td>${COLUMNS[kind].map((c) => `<td>${cell(card, c)}</td>`).join('')}<td>${checkedCell(card, today)}</td></tr>`).join('')}</tbody></table>`;
}

export function renderDirectory(snapshot, { query = '', stale = false, options = {}, now = new Date() } = {}) {
  const today = localDate(now);
  const all = cardsOf(snapshot);
  const old = selectCards(all, { stale: true, today }).length;
  const body = `<h1>${t('directoryTitle')}</h1>
<form class="search" action="/directory"><input type="search" name="q" value="${esc(query)}" aria-label="${t('search')}"> <button>${t('search')}</button>${query || stale ? ` <a href="/directory">${t('all')}</a>` : ''}</form>
${old > 0 ? `<p><a class="late" href="/directory?stale=1">${t('staleCount', { n: old, days: STALE_DAYS })}</a></p>` : ''}
${Object.keys(CARD_KINDS).map((kind) => `<section id="${kind}"><h2>${esc(words.titles[kind])}</h2>${table(snapshot, kind, selectCards(all, { kind, query, stale, today }), today)}</section>`).join('\n')}`;
  return page({ title: t('directoryTitle'), body, snapshot, options, now });
}

/** The page of one card, or null when it does not exist. */
export function renderCard(snapshot, kind, name, { options = {}, now = new Date() } = {}) {
  const card = findCard(cardsOf(snapshot), kind, name);
  if (!card) return null;
  const { texts, lists, one, many } = CARD_KINDS[kind];
  const row = (label, values) => (values.length === 0 ? '' : `<tr><th>${esc(label)}</th><td>${values.join('<br>')}</td></tr>`);
  const own = [...texts, ...Object.keys(one), ...Object.keys(many), ...lists].map((key) => row(words.fields[key], valuesOf(snapshot, card, key)));
  const back = [...backLinks(cardsOf(snapshot), kind, name)].map(([key, from]) => row(words.back[key], from.map(cardLink)));
  if (kind === 'site') back.push(row(words.titles.person, peopleOf(cardsOf(snapshot), card).map(cardLink)));
  const items = kind === 'person' ? allItems(snapshot.repo.registers).filter((i) => !isClosed(i) && personOf(cardsOf(snapshot), i.owner) === card) : [];
  const body = `<h1>${esc(titleOf(card))}</h1><p><a href="/directory#${kind}">${esc(words.titles[kind])}</a> · ${CARD_KINDS[kind].ages === false ? '' : `${t('colChecked')} ${checkedCell(card, localDate(now))} · `}<code>${esc(card.path)}</code></p>
<table class="card"><tbody>${[...own, ...back].join('')}</tbody></table>
${md(snapshot, card.text)}
${kind === 'person' ? `<section id="items"><h2>${t('followUpTitle')}</h2>${items.length === 0 ? none() : `<ul>${items.map((i) => `<li><strong>${esc(i.id)}</strong> ${inlineMd(i.title)}${i.due ? ` <small>${esc(i.due)}</small>` : ''} ${i.project ? linkTo(snapshot, 'project', i.project) : ''}</li>`).join('')}</ul>`}</section>` : ''}`;
  return page({ title: titleOf(card), body, snapshot, options, now });
}

/** On the home page: the processes to do now, and the runs in progress. Nothing when there is none. */
export function processesBlock(snapshot, now) {
  const due = cardsOf(snapshot).filter((c) => isDue(c, localDate(now)));
  if (due.length === 0) return '';
  return `<section id="processes"><h2><a href="/directory#process">${t('processesDue')}</a></h2><ul>${due.map((c) => `<li>${cardLink(c)} <small>${[...valuesOf(snapshot, c, 'next'), ...valuesOf(snapshot, c, 'mode')].join(' · ')}</small></li>`).join('')}</ul></section>`;
}

/** On the home page: the trips to come. */
export function tripsBlock(snapshot, now) {
  const trips = nextTrips(cardsOf(snapshot), localDate(now));
  if (trips.length === 0) return '';
  return `<section id="trips"><h2><a href="/directory#trip">${t('tripsNext')}</a></h2><ul>${trips.map((c) => `<li>${cardLink(c)} <small>${[esc(`${c.data.start} – ${c.data.end}`), ...valuesOf(snapshot, c, 'site'), ...valuesOf(snapshot, c, 'status')].join(' · ')}</small></li>`).join('')}</ul></section>`;
}

/** On the follow-up page of a project: its people, teams and applications. */
export function projectCards(snapshot, project) {
  const cards = selectCards(cardsOf(snapshot), { project, today: localDate() });
  if (cards.length === 0) return '';
  return `<section id="project-cards"><h2>${t('directoryTitle')}</h2><ul>${Object.keys(CARD_KINDS).map((kind) => [kind, cards.filter((c) => c.kind === kind)]).filter(([, l]) => l.length > 0)
    .map(([kind, l]) => `<li>${esc(words.titles[kind])} : ${l.map(cardLink).join(', ')}</li>`).join('')}</ul></section>`;
}
