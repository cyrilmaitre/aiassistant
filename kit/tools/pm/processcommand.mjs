// `pm process <name> …`: how to do a process now, and the journal of its runs. Every change is pushed at once, so two agents
// never do the same process at the same time and a run that was cut is seen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findCard, readCards, titleOf } from './cards.mjs';
import { loadRepo } from './load.mjs';
import { localDate } from './numbering.mjs';
import { PmError } from './pmerror.mjs';
import { MODES, mustAsk, nextDate, processOf, RESULTS, withKeys, withRun } from './processes.mjs';
import { reserveAndPush } from './reserve.mjs';
import { makeSource, worktreeSource } from './source.mjs';

const USAGE = `usage: pm process <name> [start | note "<text>" | ${RESULTS.join(' | ')} ["<text>"] | mode <${MODES.join('|')}>]`;

function cardOf(cards, name) {
  const card = findCard(cards, 'process', name);
  if (!card) throw new PmError(`unknown process: ${name ?? '(none)'} (see \`pm list process\`)`);
  return card;
}

const RULES = {
  draft: 'DRAFT: the PO has not read these steps yet. Do not run it: show it to the PO.',
  guided: 'GUIDED: do the free steps; before each step marked ASK, show the PO exactly what will happen and wait for a clear yes.',
  alone: 'ALONE: do the steps, then report to the PO; stop only before the steps marked ASK.',
};

function describe(card, today, started = false) {
  const p = processOf(card);
  const lines = [`# ${titleOf(card)} (${card.path})`, RULES[p.mode]];
  if (p.changed) lines.push('! The steps changed since the PO let it run alone: guided until the PO approves them again.');
  if (started) lines.push('The run is open: close it with `done`, `failed` or `cancelled`.');
  else if (p.open) lines.push(`! A run is OPEN since ${p.open.date}${p.open.note ? ` (${p.open.note})` : ''}: find out what was really done before you go on. Never do a step twice.`);
  if (card.data.next) lines.push(`Date: ${card.data.next}${card.data.next <= today ? ' (due)' : ''}`);
  const last = p.runs.find((r) => r.state !== 'open' && !r.bad);
  if (last) lines.push(`Last run: ${last.date}, ${last.state}${last.note ? ` (${last.note})` : ''}`);
  for (const s of p.steps) lines.push(`${mustAsk(s, p.mode) ? 'ASK ' : 'free'} | ${s.text.split('\n').join('\n     | ')}`);
  return [...lines, '', card.sourceText.trimEnd()].join('\n');
}

/** The new text of the card, or a PmError that says why the change is refused. */
export function changeCard(card, action, text, today) {
  const p = processOf(card);
  const source = card.sourceText;
  if (action === 'mode') {
    if (!MODES.includes(text)) throw new PmError(`the mode is one of: ${MODES.join(', ')}`);
    if (text !== 'alone') return withKeys(source, { mode: text, approved: null });
    if (p.open) throw new PmError('a run is open: close it first');
    if (p.mode === 'draft') throw new PmError('a draft goes through the mode guided first');
    if (!p.runs.some((r) => r.state === 'done')) throw new PmError('it was never done guided until its end: not alone yet');
    return withKeys(source, { mode: 'alone', approved: p.fp });
  }
  if (action === 'start') {
    if (p.open) throw new PmError(`a run is already open since ${p.open.date}${p.open.note ? ` (${p.open.note})` : ''}: go on with it, or close it`);
    if (p.mode === 'draft') throw new PmError('the PO has not read this process yet (mode draft)');
    return withRun(source, { date: today, state: 'open', note: text });
  }
  if (!p.open) throw new PmError('no run is open: `pm process <name> start` first');
  if (action === 'note') {
    if (!text) throw new PmError(USAGE);
    return withRun(source, { ...p.open, note: text });
  }
  if (action !== 'done' && !text) throw new PmError(`say why it is ${action}`);
  const written = withRun(source, { date: p.open.date, state: action, note: text });
  if (action !== 'done') return written;
  const { every, next } = card.data;
  return withKeys(written, { checked: today, ...(next && { next: every ? nextDate(next, every, today) : null }) });
}

export function processCommand({ root, ref, args, out, now = new Date(), hooks }) {
  const [name, action, ...rest] = args;
  const today = localDate(now);
  if (!action) { out(describe(cardOf(loadRepo(makeSource(root, ref)).cards, name), today)); return 0; }
  if (!['start', 'note', 'mode', ...RESULTS].includes(action) || rest.length > 1) throw new PmError(USAGE);
  const text = (rest[0] ?? '').trim();
  if (/[\r\n]/.test(text)) throw new PmError('the text must be a single line');
  reserveAndPush(root, (dir) => {
    const card = cardOf(readCards(worktreeSource(dir)), name);
    const sourceText = readFileSync(join(dir, card.path), 'utf8');
    const changed = changeCard({ ...card, sourceText }, action, text, today);
    if (changed === sourceText) throw new PmError('nothing changes: it is already written');
    return { files: { [card.path]: changed }, message: `docs(process): ${name} ${action}${action === 'mode' ? ` ${text}` : ''}`, result: null };
  }, hooks);
  out(`${name}: ${action}${action === 'mode' ? ` ${text}` : ''}, written and pushed`);
  if (action === 'start') out(describe(cardOf(readCards(worktreeSource(root)), name), today, true));
  return 0;
}
