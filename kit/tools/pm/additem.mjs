// `pm add <project|action|risk|request> "<title>"…`: appends entries to a register and reserves their numbers; `pm list` prints them.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRepo } from './load.mjs';
import { highestItemNumber, localDate } from './numbering.mjs';
import { PmError } from './pmerror.mjs';
import { isLate, KINDS, registerPath, selectItems } from './registers.mjs';
import { reserveAndPush } from './reserve.mjs';
import { makeSource } from './source.mjs';
import { infoLabel, vocab } from './vocab.mjs';

const words = vocab.registers;
const DEFAULTS = { project: { status: 'active', health: 'green' }, action: { status: 'toDo' }, risk: { status: 'open', level: 'medium' }, request: { status: 'toDo' } };

function kindOf(name) {
  if (!Object.hasOwn(KINDS, name ?? '')) throw new PmError(`the kind is one of: ${Object.keys(KINDS).join(', ')} (a person, a team, an app, a process, a site or a trip is a card: write its file, FORMAT.md section 10)`);
  return name;
}

/** Appends the entries, all with the same options. Returns { ids }. `values`: owner, due, project, level, health (the words of the files). */
export function addItems(root, kindName, titles, { values = {}, proposed = false, now = new Date(), hooks } = {}) {
  const kind = kindOf(kindName);
  const { letter, required, optional, values: lists } = KINDS[kind];
  const clean = titles.map((t) => t.trim());
  if (clean.length === 0 || clean.some((t) => t === '' || /[\r\n]/.test(t))) throw new PmError('each title must be a non-empty single line');
  if (proposed && !words.statuses[kind].proposed) throw new PmError(`--proposed does not apply to a ${kind}`);
  const allowed = [...required, ...optional];
  for (const key of Object.keys(values)) if (!allowed.includes(key)) throw new PmError(`--${key} does not apply to a ${kind}`);
  if (required.includes('requester') && !values.requester) throw new PmError('--requester is needed: who asks');
  if (required.includes('owner') && !proposed && !values.owner) throw new PmError('--owner is needed (or --proposed, and the PO names the owner)');
  const defaults = DEFAULTS[kind];
  const fields = { ...values, date: localDate(now), status: words.statuses[kind][proposed ? 'proposed' : defaults.status] };
  for (const [key, list] of Object.entries(lists)) fields[key] ??= words[list][defaults[key]];
  const info = ['date', 'status', 'health', 'level', 'requester', 'owner', 'due', 'project'].filter((k) => fields[k]).map((k) => `${infoLabel(words.infoKeys, k)} : ${fields[k]}`).join(' · ');
  const path = registerPath(kind);
  return reserveAndPush(root, (dir) => {
    const first = highestItemNumber(dir, kind) + 1;
    const ids = clean.map((_, i) => `${letter}${first + i}`);
    const before = existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : `# ${words.fileTitles[kind]}\n`;
    const blocks = clean.map((title, i) => `### ${ids[i]} — ${title}\n${info}\n`);
    return { files: { [path]: `${before.replace(/\n*$/, '\n')}\n${blocks.join('\n')}` }, message: `docs(${kind}s): ${ids.join(', ')}`, result: { ids } };
  }, hooks);
}

export function addCommand({ root, args, flags, values, out }) {
  const picked = Object.fromEntries(['owner', 'requester', 'due', 'project', 'level', 'health'].filter((k) => values[k] !== undefined).map((k) => [k, values[k]]));
  const { ids } = addItems(root, args[0], args.slice(1), { values: picked, proposed: flags.has('proposed') });
  out(`created and pushed ${ids.join(', ')}`);
  return 0;
}

export function listCommand({ root, ref, args, flags, values, out }) {
  const kind = kindOf(args[0]);
  const today = localDate();
  const items = selectItems(loadRepo(makeSource(root, ref)).registers[kind], { project: values.project, owner: values.owner, late: flags.has('late'), all: flags.has('all'), today });
  for (const i of items) {
    const state = [words.statuses[kind][i.status], i.level && words.levels[i.level], i.health && words.healths[i.health], i.requester, i.owner, i.due && `${i.due}${isLate(i, today) ? ' !' : ''}`, i.project];
    out(`${i.id} — ${i.title} (${state.filter(Boolean).join(', ')})`);
  }
  out(`${items.length} ${kind}(s)`);
  return 0;
}
