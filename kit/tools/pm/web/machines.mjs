// The « Machines » section of the home page: the state of main, what the PO has to do by hand on each machine,
// and for each slot whether it is up, what it runs, what waits and its last results. Everything comes from <docs>/ongoing/.
import { isFrozen, parseSlot, slotNames } from '../ongoing.mjs';
import { slotFacts } from '../../dispatch/overview.mjs';
import { vocab } from '../vocab.mjs';
import { esc, inlineMd, lotLink, t } from './layout.mjs';

const words = vocab.ui.machines;

/** « il y a 5 min », « il y a 3 h », « il y a 2 j ». */
export function ago(at, now) {
  const minutes = Math.max(0, Math.round((now - new Date(at)) / 60000));
  if (minutes < 60) return t('ago', { n: `${minutes} min` });
  return t('ago', { n: minutes < 48 * 60 ? `${Math.round(minutes / 60)} h` : `${Math.round(minutes / 1440)} ${t('dayUnit')}` });
}

const lotNames = (snapshot, ids) => ids.map((id) => {
  const lot = snapshot.byId?.get(id);
  return lot ? `${lotLink(lot)} ${inlineMd(lot.header.title)}` : esc(id);
}).join(', ');

function mainLine(main, now) {
  if (!main) return `<p class="none">${t('mainUnknown')}</p>`;
  const red = main.result === 'red';
  const failed = red && main.failed.length > 0 ? `<br><small>${esc(main.failed.join(' · '))}</small>` : '';
  return `<p class="main ${red ? 'error' : 'up'}"><strong>${esc(red ? t('mainRed', { n: main.reds }) : t('mainGreen'))}</strong>
<code>${esc(main.sha)}</code>, ${ago(main.at, now)}${isFrozen(main) ? `. ${t('mainFrozen')}` : ''}${failed}</p>`;
}

/** The things to do by hand of one machine: the ones the PM session wrote, and the ones its slots noticed. */
function manualOf(ongoing, machine, facts) {
  const written = (ongoing.manual?.data?.tasks ?? []).filter((x) => x.machine === machine).map((x) => `${inlineMd(x.text)} <small>(${esc(x.since)})</small>`);
  const seen = facts.flatMap((f) => (f.status?.manual ?? []).map((code) => inlineMd(words.manual[code].replace('{slot}', f.slot))));
  return [...written, ...seen];
}

function slotState({ status, offline }) {
  if (!status) return ['never', 'off'];
  if (offline) return ['offline', 'off'];
  return status.state === 'running' ? ['running', 'up'] : ['idle', 'up'];
}

function slotItem(snapshot, facts, now) {
  const { slot, status, current, waiting, handled } = facts;
  const [state, css] = slotState(facts);
  const info = status?.info ? ` · ${esc(words.infos[status.info])}${status.detail ? ` : ${esc(status.detail)}` : ''}` : '';
  const lines = [
    current ? `<strong>${lotNames(snapshot, current.lots)}</strong>, ${t('slotSince')} ${ago(current.startedAt, now)}` : '',
    waiting.length > 0 ? `${t('slotNext')} ${waiting.map((o) => lotNames(snapshot, o.lots)).join(' ; ')}` : '',
    ...handled.map((h) => `<small>${esc(words.results[h.result])} : ${lotNames(snapshot, h.lots)}, ${ago(h.at, now)}${h.note ? `. ${esc(h.note)}` : ''}</small>`),
  ].filter(Boolean);
  return `<li><span class="slot-${css}">●</span> <code>${esc(slot)}</code> ${esc(words.states[state])}${status ? `, ${t('slotSeen')} ${ago(status.seenAt, now)}` : ''}${info}${lines.map((l) => `<br>${l}`).join('')}</li>`;
}

export function machinesBlock(snapshot, now) {
  const { ongoing, machines } = snapshot.repo;
  const facts = slotNames(ongoing, machines).map((slot) => slotFacts(ongoing, slot, now));
  const blocks = machines.map(({ data }) => {
    const mine = facts.filter((f) => parseSlot(f.slot)?.machine === data.name);
    const manual = manualOf(ongoing, data.name, mine);
    if (mine.length === 0 && manual.length === 0) return '';
    const todo = manual.length > 0 ? `<div class="by-hand"><strong>${t('byHand')}</strong><ul>${manual.map((m) => `<li>${m}</li>`).join('')}</ul></div>` : '';
    return `<h3>${esc(data.title ?? data.name)}</h3>${todo}<ul class="slots">${mine.map((f) => slotItem(snapshot, f, now)).join('')}</ul>`;
  }).join('');
  return `<section id="machines"><h2>${t('machinesTitle')}</h2>${mainLine(ongoing.main?.data, now)}${blocks || `<p class="none">${t('none')}</p>`}</section>`;
}
