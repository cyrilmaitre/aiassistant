// The cards: people, teams, applications, processes (processes.mjs), sites and trips (trips.mjs), one file each in <docs>/cards/<folder>/<name>.md: a front matter, then a free text.
// A card names another one by its file name, and a project of the follow-up by its number. A new kind of card is one entry in
// CARD_KINDS and its words in lang/<language>/vocab.json.
import { basename } from 'node:path';
import { DOCS } from './config.mjs';
import { readFrontMatter } from './frontmatter.mjs';
import { Problems } from './problems.mjs';
import { checkProcess } from './processes.mjs';
import { findSecrets } from './secrets.mjs';
import { checkSite, checkTrip } from './trips.mjs';
import { joinTrimmed, splitLines } from './text.mjs';
import { isIsoDate } from './vocab.mjs';

export const CARDS_DIR = `${DOCS}/cards`;
/** After this number of days, a card has to be checked again. */
export const STALE_DAYS = 180;

/** `ages: false`: a card that is never to be checked again. `texts` and `lists`: free values; `one` and `many`: links to a kind of card, or to a project. */
export const CARD_KINDS = {
  person: { folder: 'people', texts: ['role', 'site', 'email'], lists: ['aliases'], one: { reports_to: 'person' }, many: { teams: 'team', apps: 'app', projects: 'project' } },
  team: { folder: 'teams', texts: ['summary'], lists: [], one: { lead: 'person', parent: 'team' }, many: { apps: 'app', projects: 'project' } },
  app: { folder: 'apps', texts: ['summary'], lists: ['repos', 'links', 'access'], one: { team: 'team' }, many: { contacts: 'person', depends_on: 'app', projects: 'project' } },
  process: { folder: 'processes', required: ['mode'], texts: ['summary', 'mode', 'every', 'next', 'approved'], lists: ['links', 'access'], one: { owner: 'person' }, many: { contacts: 'person', apps: 'app', projects: 'project' } },
  site: { folder: 'sites', required: ['timezone'], texts: ['summary', 'timezone', 'hours'], lists: ['days', 'holidays', 'aliases', 'links'], one: {}, many: {} },
  trip: { folder: 'trips', ages: false, required: ['site', 'start', 'end', 'status'], texts: ['summary', 'start', 'end', 'status'], lists: [], one: { site: 'site' }, many: { people: 'person', projects: 'project' } },
};
const CHECKS = { process: checkProcess, site: checkSite, trip: checkTrip };
const REQUIRED = ['name', 'title', 'checked'];
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const URL_WITH_PASSWORD = /\/\/[^/\s:@]+:[^/\s@]+@/;

const keysOf = ({ texts, lists, one, many, required = [], ages = true }) => Object.fromEntries([
  ...REQUIRED.map((k) => [k, k !== 'checked' || ages]), ...[...texts, ...lists, ...Object.keys(one), ...Object.keys(many)].map((k) => [k, required.includes(k)])]);

function readCard(kind, path, text) {
  const problems = new Problems();
  const lines = splitLines(text);
  const front = readFrontMatter(lines, path, problems, kind, keysOf(CARD_KINDS[kind]));
  return { kind, path, name: basename(path, '.md'), data: front?.data ?? {}, lineOf: front?.lineOf ?? {}, text: front ? joinTrimmed(lines.slice(front.endIndex + 1)) : '', sourceText: text, problems };
}

/** Every card, by title. A README.md in a folder is skipped. */
export function readCards(source) {
  return Object.entries(CARD_KINDS).flatMap(([kind, { folder }]) => source.listFiles(`${CARDS_DIR}/${folder}`)
    .filter((p) => p.endsWith('.md') && basename(p) !== 'README.md')
    .map((p) => readCard(kind, p, source.readFile(p) ?? '')))
    .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
}

export const titleOf = (card) => (typeof card.data.title === 'string' ? card.data.title : card.name);
export const findCard = (cards, kind, name) => cards.find((c) => c.kind === kind && c.name === name) ?? null;
const listOf = (value) => (Array.isArray(value) ? value : []);

/** Every link that leaves a card: [{ key, kind, name }]. */
export function linksOf(card) {
  const { one, many } = CARD_KINDS[card.kind];
  return [
    ...Object.entries(one).filter(([key]) => typeof card.data[key] === 'string' && card.data[key] !== '').map(([key, kind]) => ({ key, kind, name: card.data[key] })),
    ...Object.entries(many).flatMap(([key, kind]) => listOf(card.data[key]).map((name) => ({ key, kind, name }))),
  ];
}

/** The cards that name this one: Map of "<kind>.<key>" (e.g. "person.teams": the members of a team) -> cards. */
export function backLinks(cards, kind, name) {
  const found = new Map();
  for (const card of cards) {
    for (const link of linksOf(card)) {
      if (link.kind !== kind || link.name !== name) continue;
      const key = `${card.kind}.${link.key}`;
      found.set(key, [...(found.get(key) ?? []), card]);
    }
  }
  return found;
}

/** The person an owner of the follow-up is: same title, file name or alias. */
export function personOf(cards, owner) {
  const wanted = (owner ?? '').trim().toLowerCase();
  return cards.find((c) => c.kind === 'person' && wanted !== '' && [titleOf(c), c.name, ...listOf(c.data.aliases)].some((n) => n.toLowerCase() === wanted)) ?? null;
}

/** `today`: YYYY-MM-DD. */
export const isStale = (card, today) => CARD_KINDS[card.kind].ages !== false && (!isIsoDate(card.data.checked ?? '') || (Date.parse(today) - Date.parse(card.data.checked)) / 86400000 > STALE_DAYS);

/** The cards that hold every word of `query` and match the filters. */
export function selectCards(cards, { kind = null, query = '', project = null, stale = false, today }) {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
  return cards.filter((c) => (!kind || c.kind === kind) && (!stale || isStale(c, today)) && (!project || listOf(c.data.projects).includes(project))
    && wanted.every((w) => c.sourceText.toLowerCase().includes(w)));
}

function checkValues(card, problems) {
  const { kind, path, data } = card;
  const at = (key) => card.lineOf[key] ?? 1;
  const { texts, lists, one, many } = CARD_KINDS[kind];
  if ('name' in data && data.name !== card.name) problems.error(path, at('name'), `name (${data.name}) must be the file name (${card.name})`);
  if (!NAME.test(card.name)) problems.error(path, 1, `the file name is lowercase kebab-case (a-z, 0-9, -): ${card.name}`);
  if ('checked' in data && !(typeof data.checked === 'string' && isIsoDate(data.checked))) problems.error(path, at('checked'), `checked must be a date YYYY-MM-DD: ${data.checked}`);
  if ('title' in data && (typeof data.title !== 'string' || data.title.trim() === '')) problems.error(path, at('title'), 'title must be a non-empty text');
  for (const key of [...texts, ...Object.keys(one)]) if (key in data && typeof data[key] !== 'string') problems.error(path, at(key), `${key} must be a text, not a list`);
  for (const key of [...lists, ...Object.keys(many)]) if (key in data && !Array.isArray(data[key])) problems.error(path, at(key), `${key} must be a list: [a, b]`);
}

/** Never a password, a token or a key. The address of a colleague is allowed. */
function checkSecrets(card, problems) {
  for (const { line, what } of findSecrets(card.sourceText)) if (what !== 'an e-mail address') problems.error(card.path, line, `${what}: not allowed in a card`);
  card.sourceText.split('\n').forEach((line, i) => { if (URL_WITH_PASSWORD.test(line)) problems.error(card.path, i + 1, 'a link with a password: not allowed in a card'); });
}

/** A chain that comes back to its start (someone who reports to themselves, through others). */
function checkLoop(cards, card, key, problems) {
  const seen = new Set();
  for (let c = card; c && !seen.has(c.name); c = findCard(cards, card.kind, c.data[key])) {
    seen.add(c.name);
    if (c.data[key] === card.name) { problems.error(card.path, card.lineOf[key] ?? 1, `${key}: ${card.name} comes back to itself`); return; }
  }
}

/** Keys, values, links that exist, no secret. A card may be deleted, once nothing names it. */
export function checkCards(cards, registers, problems) {
  const projects = new Set((registers?.project ?? []).map((p) => p.id));
  for (const card of cards) {
    problems.addAll(card.problems);
    checkValues(card, problems);
    checkSecrets(card, problems);
    if (card.problems.errorCount === 0) CHECKS[card.kind]?.(card, problems);
    for (const { key, kind, name } of linksOf(card)) {
      if (kind === 'project' ? !projects.has(name) : !findCard(cards, kind, name)) problems.error(card.path, card.lineOf[key] ?? 1, `${key}: unknown ${kind} ${name}`);
    }
    if (card.kind === 'person') checkLoop(cards, card, 'reports_to', problems);
    if (card.kind === 'team') checkLoop(cards, card, 'parent', problems);
  }
}
