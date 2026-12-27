// The processes: cards of a task that comes back (a form, a request, a report). An agent does it once with the PO and writes
// the steps; then it does it again and asks before each step with an effect; then alone, if the PO says so.
//   mode: draft (the PO has not read it yet), guided, or alone
//   `[stop]` in a step: always ask the PO. `[allowed]`: the PO lets this step pass, but only in the mode alone.
//   approved: the fingerprint of the steps the PO let run alone; when the steps change, the process is guided again.
import { fingerprint } from './answers-format.mjs';
import { fenceMask, joinTrimmed, splitLines } from './text.mjs';
import { isIsoDate, vocab } from './vocab.mjs';

const words = vocab.processes;
export const MODES = ['draft', 'guided', 'alone'];
/** Months of each period; a week is 7 days. */
const PERIODS = { week: 0, month: 1, quarter: 3, year: 12 };
export const RESULTS = ['done', 'failed', 'cancelled'];

const STEP = /^\d+[.)][ \t]+\S/;
const MARKS = /\[(stop|allowed)\]/gi;
const stateOf = (label) => Object.keys(words.states).find((k) => words.states[k] === label) ?? null;
const runLine = ({ date, state, note }) => `- ${date} — ${words.states[state]}${note ? ` — ${note}` : ''}`;

/** The lines under `## <title>`, up to the next heading of the same level: { start, end }, or null. */
function sectionOf(lines, mask, title) {
  const at = lines.findIndex((l, i) => !mask[i] && l.trimEnd() === `## ${title}`);
  if (at === -1) return null;
  const next = lines.findIndex((l, i) => i > at && !mask[i] && /^##?\s/.test(l));
  return { start: at + 1, end: next === -1 ? lines.length : next };
}

function readSteps(lines, mask, { start, end }) {
  const steps = [];
  for (let i = start; i < end; i += 1) {
    if (!mask[i] && STEP.test(lines[i])) steps.push({ line: i + 1, text: lines[i].trimEnd() });
    else if (steps.length > 0) steps.at(-1).text += `\n${lines[i].trimEnd()}`;
  }
  return steps.map(({ line, text }) => {
    const marks = [...text.matchAll(MARKS)].map((m) => m[0]);
    return { line, text: text.trimEnd(), marks, mark: marks.length === 0 ? null : marks.some((m) => m !== '[allowed]') ? 'stop' : 'allowed' };
  });
}

function readRuns(lines, { start, end }) {
  const runs = [];
  for (let i = start; i < end; i += 1) {
    if (lines[i].trim() === '') continue;
    const m = /^- (\d{4}-\d{2}-\d{2}) — ([^—]+?)(?: — (.*))?$/.exec(lines[i].trimEnd());
    const state = m && isIsoDate(m[1]) ? stateOf(m[2]) : null;
    runs.push(state ? { line: i + 1, date: m[1], state, note: m[3] ?? '' } : { line: i + 1, bad: lines[i] });
  }
  return runs;
}

/** What the text of a process card says: { steps, runs, open, fp, mode }. `mode` is the one that really applies. */
export function processOf(card) {
  const lines = splitLines(card.sourceText);
  const mask = fenceMask(lines);
  const steps = sectionOf(lines, mask, words.steps);
  const first = steps ? lines.findIndex((l, i) => i >= steps.start && i < steps.end && !mask[i] && STEP.test(l)) : -1;
  const runs = sectionOf(lines, mask, words.runs);
  const fp = steps ? fingerprint(joinTrimmed(lines.slice(steps.start, steps.end)).replace(/^\n+/, '')) : null;
  const list = runs ? readRuns(lines, runs) : [];
  const changed = card.data.mode === 'alone' && card.data.approved !== fp;
  return {
    steps: steps ? readSteps(lines, mask, steps) : [], strayMark: steps !== null && lines.slice(steps.start, first === -1 ? steps.end : first).some((l) => l.search(MARKS) !== -1), runs: list, open: list.find((r) => r.state === 'open') ?? null, fp, changed,
    mode: changed ? 'guided' : MODES.includes(card.data.mode) ? card.data.mode : 'draft',
  };
}

/** What the agent does at a step: go on, or ask the PO first. */
export const mustAsk = (step, mode) => step.mark === 'stop' || (step.mark === 'allowed' && mode !== 'alone');

/** `today`: YYYY-MM-DD. To do now: its date has come, or a run is open. */
export const isDue = (card, today) => card.kind === 'process' && ((isIsoDate(card.data.next ?? '') && card.data.next <= today) || processOf(card).open !== null);

/** The first date after `today`, whole periods after `from`. The last day of a month stays a last day. */
export function nextDate(from, every, today) {
  const [y, m, d] = from.split('-').map(Number);
  const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
  const isLast = d === lastDay(y, m);
  for (let n = 1; ; n += 1) {
    let date;
    if (every === 'week') date = new Date(Date.UTC(y, m - 1, d + 7 * n));
    else {
      const months = m - 1 + PERIODS[every] * n;
      const [year, month] = [y + Math.floor(months / 12), (months % 12) + 1];
      date = new Date(Date.UTC(year, month - 1, isLast ? lastDay(year, month) : Math.min(d, lastDay(year, month))));
    }
    const text = date.toISOString().slice(0, 10);
    if (text > today) return text;
  }
}

/** The card with some keys of its header changed (null: removed). */
export function withKeys(text, values) {
  const lines = splitLines(text);
  for (const [key, value] of Object.entries(values)) {
    const end = lines.indexOf('---', 1);
    const at = lines.findIndex((l, i) => i > 0 && i < end && l.startsWith(`${key}:`));
    const line = value === null ? [] : [`${key}: ${value}`];
    if (at === -1) lines.splice(end, 0, ...line);
    else lines.splice(at, 1, ...line);
  }
  return lines.join('\n');
}

/** The card with a run written: in place of the open one, else first of the list (the section is created when missing). */
export function withRun(text, run) {
  const lines = splitLines(text.replace(/\n*$/, '\n'));
  const open = processOf({ sourceText: text, data: {} }).open;
  if (open) { lines[open.line - 1] = runLine(run); return lines.join('\n'); }
  const section = sectionOf(lines, fenceMask(lines), words.runs);
  if (!section) return `${lines.join('\n')}\n## ${words.runs}\n${runLine(run)}\n`;
  lines.splice(section.start, 0, runLine(run));
  return lines.join('\n');
}

export function checkProcess(card, problems) {
  const { path, data } = card;
  const at = (key) => card.lineOf[key] ?? 1;
  if (typeof data.mode === 'string' && !MODES.includes(data.mode)) problems.error(path, at('mode'), `mode must be one of ${MODES.join(', ')}: ${data.mode}`);
  if (typeof data.every === 'string' && !Object.hasOwn(PERIODS, data.every)) problems.error(path, at('every'), `every must be one of ${Object.keys(PERIODS).join(', ')}: ${data.every}`);
  if (typeof data.next === 'string' && !isIsoDate(data.next)) problems.error(path, at('next'), `next must be a date YYYY-MM-DD: ${data.next}`);
  const { steps, runs, changed, strayMark } = processOf(card);
  if (steps.length === 0) problems.error(path, 1, `a process needs a section "## ${words.steps}" with numbered steps (1. …)`);
  if (strayMark) problems.error(path, 1, `a mark [stop] or [allowed] stands before the first step of "## ${words.steps}": write it in its step`);
  for (const s of steps) for (const m of s.marks) if (!['[stop]', '[allowed]'].includes(m)) problems.error(path, s.line, `write ${m.toLowerCase()} in lowercase`);
  for (const r of runs) if (r.bad) problems.error(path, r.line, `malformed run (expected "- YYYY-MM-DD — ${Object.values(words.states).join(' | ')} — note"): ${r.bad}`);
  if (runs.filter((r) => r.state === 'open').length > 1) problems.error(path, 1, 'only one run may be open');
  if (changed) problems.warn(path, at('approved'), 'the steps are not the ones the PO let run alone: the process is guided until the PO approves them again (pm process <name> mode alone)');
}
