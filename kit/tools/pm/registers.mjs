// The registers of the follow-up: projects, actions, risks and requests, one file each in <docs>, one `###` block per entry:
//   ### A12 — Send the figures
//   Date : 2026-01-14 · Status : to do · Owner : Alex · Due : 2026-01-20 · Project : P3
//   Free text.
// A new kind of entry is one line in KINDS, its words in lang/<language>/vocab.json, and its table on the page.
import { basename } from 'node:path';
import { splitBlocks } from './blocks.mjs';
import { DOCS } from './config.mjs';
import { looksLikeInfoLine, parseInfoLine } from './infoline.mjs';
import { fenceMask, joinTrimmed, splitLines } from './text.mjs';
import { infoLabel, isIsoDate, vocab } from './vocab.mjs';

/** `values`: the fields with a closed list of words; `closed`: the statuses of an entry that needs nothing more. */
export const KINDS = {
  project: { letter: 'P', file: 'PROJECTS', required: ['date', 'status', 'health', 'owner'], optional: ['due'], values: { health: 'healths' }, closed: ['finished'] },
  action: { letter: 'A', file: 'ACTIONS', required: ['date', 'status', 'owner'], optional: ['due', 'project'], values: {}, closed: ['done', 'cancelled'] },
  risk: { letter: 'R', file: 'RISKS', required: ['date', 'status', 'level', 'owner'], optional: ['due', 'project'], values: { level: 'levels' }, closed: ['closed'] },
  request: { letter: 'Q', file: 'REQUESTS', required: ['date', 'status', 'requester'], optional: ['owner', 'due', 'project'], values: {}, closed: ['answered', 'cancelled'] },
};
const words = vocab.registers;
const keyOf = (map, label) => Object.keys(map).find((k) => map[k] === label) ?? null;

export const registerPath = (kind) => `${DOCS}/${KINDS[kind].file}.md`;
/** ACTIONS.md, and an archive like ACTIONS-2026.md. */
const fileOf = (kind) => new RegExp(`^${KINDS[kind].file}(?:-[\\w-]+)?\\.md$`);
export const isRegisterFile = (kind, path) => fileOf(kind).test(basename(path));
export const isRegisterPath = (path) => path.startsWith(`${DOCS}/`) && !path.slice(DOCS.length + 1).includes('/') && Object.keys(KINDS).some((kind) => isRegisterFile(kind, path));

export const isClosed = (item) => KINDS[item.kind].closed.includes(item.status);
export const isProposed = (item) => item.status === 'proposed';
/** `today`: YYYY-MM-DD. */
export const isLate = (item, today) => !isClosed(item) && !isProposed(item) && item.due !== null && item.due < today;

/** The canonical value of each field of an info line; every wrong one is reported. */
function readInfo(kind, line, where, problems) {
  const { required, optional, values } = KINDS[kind];
  const error = (text) => problems.error(where.file, where.line, text);
  const info = parseInfoLine(line, words.infoKeys, where, problems);
  const label = (key) => infoLabel(words.infoKeys, key);
  for (const key of Object.keys(info)) if (![...required, ...optional].includes(key)) error(`"${label(key)}" is not a field of this file`);
  const status = keyOf(words.statuses[kind], info.status);
  if (info.status !== undefined && !status) error(`invalid status: ${info.status} (one of: ${Object.values(words.statuses[kind]).join(', ')})`);
  // An entry proposed by an agent may still lack its owner: the PO names one when accepting it.
  for (const key of required) if (info[key] === undefined && !(key === 'owner' && status === 'proposed')) error(`"${label(key)}" is missing`);
  for (const key of ['date', 'due']) if (info[key] !== undefined && !isIsoDate(info[key])) error(`"${label(key)}" is not a date YYYY-MM-DD: ${info[key]}`);
  const out = { date: info.date ?? null, status, owner: info.owner ?? null, requester: info.requester ?? null, due: info.due ?? null, project: info.project ?? null };
  for (const [key, list] of Object.entries(values)) {
    out[key] = keyOf(words[list], info[key]);
    if (info[key] !== undefined && !out[key]) error(`invalid ${label(key)}: ${info[key]} (one of: ${Object.values(words[list]).join(', ')})`);
  }
  return out;
}

function readFile(kind, path, text, problems) {
  const lines = splitLines(text);
  const mask = fenceMask(lines);
  const title = new RegExp(`^### (${KINDS[kind].letter}[1-9]\\d*) — (\\S.*?)\\s*$`);
  const { blocks } = splitBlocks(lines, mask, 0, lines.length);
  const items = [];
  for (let i = blocks[0]?.start ?? lines.length; i < lines.length; i += 1) {
    if (!mask[i] && /^##?(?!#)/.test(lines[i])) problems.error(path, i + 1, `unexpected heading between entries: ${lines[i]}`);
  }
  for (const { start, end } of blocks) {
    const m = title.exec(lines[start]);
    if (!m) { problems.error(path, start + 1, `malformed title (expected "### ${KINDS[kind].letter}12 — Title"): ${lines[start]}`); continue; }
    const hasInfo = start + 1 < end && looksLikeInfoLine(lines[start + 1]);
    if (!hasInfo) { problems.error(path, start + 1, `${m[1]} has no info line under its title`); continue; }
    items.push({
      kind, id: m[1], title: m[2], path, line: start + 1, ...readInfo(kind, lines[start + 1], { file: path, line: start + 2 }, problems),
      text: joinTrimmed(lines.slice(start + 2, end)), sourceText: joinTrimmed(lines.slice(start, end)),
    });
  }
  return items;
}

/** Every entry of every register: { project: [], action: [], risk: [], request: [] }. */
export function readRegisters(source, problems) {
  const paths = source.listFiles(DOCS);
  return Object.fromEntries(Object.keys(KINDS).map((kind) => [kind,
    paths.filter((p) => isRegisterFile(kind, p)).flatMap((p) => readFile(kind, p, source.readFile(p) ?? '', problems))]));
}

export const allItems = (registers) => Object.values(registers ?? {}).flat();

/** Unique ids, and projects that exist (also the `project` of a lot). */
export function checkRegisters(registers, lots, problems) {
  const seen = new Map();
  for (const item of allItems(registers)) {
    if (seen.has(item.id)) problems.error(item.path, item.line, `duplicate id ${item.id} (also in ${seen.get(item.id)})`);
    seen.set(item.id, item.path);
  }
  const projects = new Set((registers?.project ?? []).map((p) => p.id));
  for (const item of allItems(registers)) if (item.project && !projects.has(item.project)) problems.error(item.path, item.line, `${item.id}: unknown project ${item.project}`);
  for (const lot of lots) if (lot.header.project && !projects.has(lot.header.project)) problems.error(lot.path, 1, `unknown project: ${lot.header.project}`);
}

/** The entries of one kind that match { project, owner, late, all }; the closed ones only with `all`. The nearest due date first. */
export function selectItems(items, { project = null, owner = null, late = false, all = false, today }) {
  return items
    .filter((i) => (all || !isClosed(i)) && (!project || i.project === project || i.id === project) && (!owner || (i.owner ?? '').toLowerCase() === owner.toLowerCase()) && (!late || isLate(i, today)))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id.localeCompare(b.id, 'en', { numeric: true }));
}
