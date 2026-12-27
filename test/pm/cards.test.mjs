// The cards of people, teams and applications: format, links, commands and pages.
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { isWhitelisted } from '../../kit/tools/pm/branch.mjs';
import { cardCommand, listCards } from '../../kit/tools/pm/cardcommands.mjs';
import { backLinks, isStale, personOf, selectCards } from '../../kit/tools/pm/cards.mjs';
import { runCheck } from '../../kit/tools/pm/check.mjs';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { checkFiles, commitAll, errorsOf, makeGitRepo } from './helpers.mjs';

const card = (name, title, more = '', text = '') => `---\nname: ${name}\ntitle: ${title}\n${more}checked: 2026-01-14\n---\n${text}`;
const ALEX = 'assets/cards/people/alex-martin.md';
const SAM = 'assets/cards/people/sam-durand.md';
const TEAM = 'assets/cards/teams/payments.md';
const APP = 'assets/cards/apps/invoice-api.md';
const FILES = {
  'assets/PROJECTS.md': '# Projets\n\n### P1 — Portail\nDate : 2026-01-05 · Statut : actif · Santé : vert · Responsable : Alex\n',
  'assets/ACTIONS.md': '# Actions\n\n### A1 — Envoyer\nDate : 2026-01-05 · Statut : à faire · Responsable : alex · Projet : P1\n',
  [ALEX]: card('alex-martin', 'Alex Martin', "role: Responsable d'équipe\nemail: alex@example.com\naliases: [Alex]\nreports_to: sam-durand\nteams: [payments]\napps: [invoice-api]\nprojects: [P1]\n"),
  [SAM]: card('sam-durand', 'Sam Durand', 'site: Lyon\n'),
  [TEAM]: card('payments', 'Paiements', 'lead: alex-martin\n'),
  [APP]: card('invoice-api', 'API <b>factures</b>', 'team: payments\ncontacts: [alex-martin]\nrepos: [https://git.example.com/invoice, "javascript:alert(1)"]\nprojects: [P1]\n', '## Architecture\nVoir [Sam](../people/sam-durand.md) <script>x</script>.\n'),
};
const errors = (more) => errorsOf(checkFiles({ ...FILES, ...more })).join('\n');

test('cards: right files pass; each wrong value is named', () => {
  assert.equal(errors({}), '');
  const sam = (more, name = 'sam-durand') => errors({ [SAM]: card(name, 'Sam', more) });
  assert.match(sam('teams: [none]\n'), /sam-durand\.md:4 teams: unknown team none/);
  assert.match(sam('projects: [P9]\n'), /unknown project P9/);
  assert.match(sam('reports_to: alex-martin\n'), /comes back to itself/);
  assert.match(sam('reports_to: sam-durand\n'), /comes back to itself/);
  assert.match(sam('teams: payments\n'), /teams must be a list/);
  assert.match(sam('site: [a, b]\n'), /site must be a text/);
  assert.match(sam('summary: x\n'), /unknown front matter key: summary/);
  assert.match(sam('', 'sam'), /must be the file name/);
  assert.match(errors({ [SAM]: card('sam-durand', 'Sam').replace('2026-01-14', '2026-02-30') }), /checked must be a date/);
  assert.match(errors({ [SAM]: 'text\n' }), /must start with a front matter/);
  assert.match(errors({ 'assets/cards/apps/Bad_Name.md': card('Bad_Name', 'X') }), /kebab-case/);
  assert.match(errors({ [APP]: card('invoice-api', 'X', '', 'password: abc\n') }), /not allowed in a card/);
  assert.match(errors({ [APP]: card('invoice-api', 'X', 'repos: [https://me:pw@git.example.com/x]\n') }), /link with a password/);
  assert.equal(errors({ 'assets/cards/people/README.md': 'notes\n' }), '');
  assert.ok(isWhitelisted(ALEX) && !isWhitelisted('src/cards/people/alex.md'));
});

test('cards: links from both sides, owner, age, search', () => {
  const repo = makeGitRepo(FILES);
  try {
    const { cards } = loadRepo(worktreeSource(repo.root));
    assert.deepEqual([...backLinks(cards, 'team', 'payments').keys()].sort(), ['app.team', 'person.teams']);
    for (const owner of ['alex', 'Alex Martin', 'alex-martin']) assert.equal(personOf(cards, owner)?.name, 'alex-martin', owner);
    assert.equal(personOf(cards, null), null);
    const sam = cards.find((c) => c.name === 'sam-durand');
    assert.equal(isStale(sam, '2026-07-13'), false, '180 days');
    assert.equal(isStale(sam, '2026-07-14'), true, '181 days');
    assert.deepEqual(selectCards(cards, { query: 'LYON sam', today: '2026-01-14' }).map((c) => c.name), ['sam-durand']);
    const lines = [];
    const ctx = { root: repo.root, ref: null, flags: new Set(), values: {}, out: (l) => lines.push(l) };
    cardCommand({ ...ctx, args: ['alex-martin'] });
    assert.ok(lines.includes('Référent de : API <b>factures</b> (invoice-api)') && lines.includes('A1 — Envoyer'), lines.join('\n'));
    assert.throws(() => cardCommand({ ...ctx, args: ['nobody'] }), /unknown card/);
    listCards({ ...ctx, args: ['person', 'lyon'] });
    assert.equal(lines.at(-1), '1 person(s)');
  } finally { repo.cleanup(); }
});

test('cards: one may be deleted once nothing names it', () => {
  const repo = makeGitRepo({ ...FILES, 'assets/cards/people/old-card.md': card('old-card', 'Old') });
  try {
    rmSync(join(repo.root, 'assets/cards/people/old-card.md'));
    assert.equal(runCheck({ root: repo.root }).problems.errorCount, 0);
    rmSync(join(repo.root, SAM));
    commitAll(repo.root, 'delete');
    assert.match(runCheck({ root: repo.root }).problems.items.map((p) => p.message).join(), /unknown person sam-durand/);
  } finally { repo.cleanup(); }
});

test('cards: the directory, a card, and the project page; the text is escaped', async () => {
  const repo = makeGitRepo(FILES);
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  try {
    const call = (path) => fetch(`http://127.0.0.1:${running.port}${path}`);
    const get = async (path) => (await call(path)).text();
    const all = await get('/directory');
    for (const part of ['/directory/person/alex-martin', '/directory/team/payments', 'API &lt;b&gt;factures', 'Membres']) assert.ok(all.includes(part), part);
    const found = await get('/directory?q=lyon');
    assert.ok(found.includes('Sam Durand') && !found.includes('Alex Martin'));
    assert.ok(!(await get('/directory?q=%22%3E%3Cscript%3Ex')).includes('"><script>x'));
    const app = await get('/directory/app/invoice-api');
    assert.ok(app.includes('href="https://git.example.com/invoice"') && app.includes('href="/directory/person/sam-durand"') && app.includes('Connue par'));
    assert.ok(!app.includes('href="javascript') && !app.includes('<script>x'));
    assert.ok((await get('/directory/person/alex-martin')).includes('A1'));
    const project = await get('/follow-up?project=P1');
    assert.ok(project.includes('id="project-cards"') && project.includes('/directory/app/invoice-api'));
    assert.ok((await get('/follow-up?owner=Alex')).includes('/directory/person/alex-martin'));
    for (const [path, status] of [['/directory/person/nobody', 404], ['/directory/constructor/x', 404], ['/directory/person', 404], ['/directory/person/%E0', 400]]) assert.equal((await call(path)).status, status, path);
  } finally { await running.close(); repo.cleanup(); }
});

test('both languages have the same words', () => {
  const keys = (v, at = '') => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).flatMap(([k, x]) => keys(x, `${at}.${k}`)) : [at]);
  const load = (l) => JSON.parse(readFileSync(new URL(`../../kit/tools/pm/lang/${l}/vocab.json`, import.meta.url), 'utf8'));
  for (const part of ['ui', 'cards', 'mail', 'processes', 'trips', 'registers', 'answers']) assert.equal(keys(load('en')[part]).length, keys(load('fr')[part]).length);
});
