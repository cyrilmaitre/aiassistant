// Projects, actions and risks: format, rules, numbers, answers and the follow-up page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addItems } from '../../kit/tools/pm/additem.mjs';
import { checkAnswers } from '../../kit/tools/pm/answers.mjs';
import { fingerprint } from '../../kit/tools/pm/answers-format.mjs';
import { isWhitelisted } from '../../kit/tools/pm/branch.mjs';
import { runCheck } from '../../kit/tools/pm/check.mjs';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { isLate, selectItems } from '../../kit/tools/pm/registers.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { checkFiles, errorsOf, LOT_PATH, lotText, makeGitRepo, makePmFolder, originFile, runGit, writeFiles } from './helpers.mjs';

const PROJECTS = '# Projets\n\n### P1 — Portail\nDate : 2026-01-05 · Statut : actif · Santé : rouge · Responsable : Alex · Échéance : 2026-03-01\nTexte.\n';
const ACTIONS = '# Actions\n\n### A1 — Envoyer les chiffres\nDate : 2026-01-05 · Statut : à faire · Responsable : Sam · Échéance : 2026-01-10 · Projet : P1\n\n### A2 — Relire <b>le contrat</b>\nDate : 2026-01-05 · Statut : proposée\nVu dans une réunion.\n\n### A3 — Finie\nDate : 2026-01-05 · Statut : faite · Responsable : Sam\n';
const RISKS = '# Risques\n\n### R1 — Retard du fournisseur\nDate : 2026-01-05 · Statut : ouvert · Niveau : élevé · Responsable : Alex · Projet : P1\n';
const FILES = { [LOT_PATH]: lotText({ header: { project: 'P1' } }), 'assets/PROJECTS.md': PROJECTS, 'assets/ACTIONS.md': ACTIONS, 'assets/RISKS.md': RISKS };
const errors = (more) => errorsOf(checkFiles({ ...FILES, ...more })).join('\n');

test('registers: right files pass; each wrong field is named', () => {
  assert.equal(errors({}), '');
  const action = (info) => errors({ 'assets/ACTIONS.md': `### A1 — X\n${info}\n` });
  assert.match(action('Date : 2026-01-05 · Statut : à faire'), /"Responsable" is missing/);
  assert.match(action('Date : 2026-02-30 · Statut : proposée'), /"Date" is not a date/);
  assert.match(action('Date : 2026-01-05 · Statut : bof · Responsable : Sam'), /invalid status: bof/);
  assert.match(action('Date : 2026-01-05 · Statut : à faire · Responsable : Sam · Projet : P9'), /unknown project P9/);
  assert.match(action('Date : 2026-01-05 · Statut : à faire · Responsable : Sam · Niveau : élevé'), /"Niveau" is not a field/);
  assert.match(action('Texte sans champs.'), /A1 has no info line/);
  assert.match(errors({ 'assets/ACTIONS-2025.md': ACTIONS }), /duplicate id A1/);
  assert.match(errors({ 'assets/RISKS.md': '### 1 — X\n' }), /malformed title/);
  assert.match(errors({ [LOT_PATH]: lotText({ header: { project: 'P7' } }) }), /unknown project: P7/);
});

test('registers: late, filters and order', () => {
  const item = (id, more) => ({ kind: 'action', id, status: 'toDo', owner: 'Sam', due: null, project: null, ...more });
  const items = [item('A1'), item('A10', { due: '2026-01-10' }), item('A2', { due: '2026-01-10' }), item('A3', { due: '2026-01-01', status: 'done' }), item('A4', { due: '2026-02-01', owner: 'Alex' })];
  const ids = (o) => selectItems(items, { today: '2026-01-11', ...o }).map((i) => i.id);
  assert.deepEqual(ids({}), ['A2', 'A10', 'A4', 'A1']);
  assert.deepEqual(ids({ late: true }), ['A2', 'A10']);
  assert.deepEqual(ids({ owner: 'alex' }), ['A4']);
  assert.equal(ids({ all: true }).length, 5);
  assert.equal(isLate(item('A5', { due: '2026-01-11' }), '2026-01-11'), false, 'due today is not late');
});

test('registers: only on the main branch', () => {
  for (const f of ['ACTIONS.md', 'ACTIONS-2025.md', 'PROJECTS.md', 'RISKS.md']) assert.ok(isWhitelisted(`assets/${f}`), f);
  for (const f of ['assets/ACTIONSCRIPT.md', 'assets/x/RISKS.md', 'src/RISKS.md']) assert.ok(!isWhitelisted(f), f);
});

test('registers: pm add reserves the numbers, several at once; a refused one leaves the folder clean', () => {
  const repo = makePmFolder(FILES);
  try {
    const { pm } = repo;
    const now = new Date(2026, 0, 14, 12);
    assert.deepEqual(addItems(pm, 'action', ['Un', 'Deux'], { values: { owner: 'Sam', project: 'P1' }, now }).ids, ['A4', 'A5']);
    assert.deepEqual(addItems(pm, 'risk', ['Trois'], { proposed: true, now }).ids, ['R2']);
    assert.ok(originFile(repo, 'assets/ACTIONS.md').endsWith('### A5 — Deux\nDate : 2026-01-14 · Statut : à faire · Responsable : Sam · Projet : P1\n'));
    assert.throws(() => addItems(pm, 'action', ['X'], { values: { owner: 'Sam', due: 'demain' } }), /is not a date/);
    assert.equal(runGit(pm, ['status', '--porcelain']).trim(), '', 'nothing lost, nothing left');
    assert.throws(() => addItems(pm, 'action', ['X']), /--owner is needed/);
    assert.throws(() => addItems(pm, 'mail', ['X']), /the kind is one of/);
    writeFiles(pm, { 'assets/RISKS.md': '# Risques\n' });
    assert.match(runCheck({ root: pm }).problems.items.map((p) => p.message).join('\n'), /R1 exists on origin\/main and must not be deleted/);
  } finally { repo.cleanup(); }
});

test('registers: an answer needs a known entry and its fingerprint', () => {
  const repo = makeGitRepo(FILES);
  try {
    const data = loadRepo(worktreeSource(repo.root));
    const fp = fingerprint(data.registers.action[0].sourceText);
    const run = (entry) => checkAnswers(`=== Réponses du PO — 2026-01-14 08:12 — origin/main abc1234 ===\n${entry}\n=== fin ===\n`, { root: repo.root, repo: data }).problems.items.map((p) => p.message).join('\n');
    assert.equal(run(`>>> action A1 [${fp}]\n| faite`), '');
    assert.equal(run('>>> nouvelle-action\n| Appeler Sam avant vendredi'), '');
    assert.match(run('>>> action A1 [00000000]\n| faite'), /obsolete fingerprint/);
    assert.match(run(`>>> risque A1 [${fp}]\n| fermer`), /unknown risk/);
    assert.match(run('>>> action A1\n| faite'), /fingerprint is required/);
  } finally { repo.cleanup(); }
});

test('registers: the page shows the follow-up, its filters and the proposals; the text is escaped', async () => {
  const repo = makeGitRepo(FILES);
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  try {
    const get = async (path) => (await fetch(`http://127.0.0.1:${running.port}${path}`)).text();
    const home = await get('/');
    const waiting = home.slice(home.indexOf('id="waiting"'), home.indexOf('id="follow-up"'));
    assert.ok(waiting.includes('A2') && waiting.includes('data-choice="valider"') && !waiting.includes('A1<'));
    const summary = home.slice(home.indexOf('id="follow-up"'), home.indexOf('id="merge-reports"'));
    for (const part of ['P1', 'A1', 'R1', '1 projet(s) · 1 action(s) ouverte(s) · 1 risque(s) ouvert(s)', 'en retard']) assert.ok(summary.includes(part), part);
    const page = await get('/follow-up?project=P1');
    assert.ok(page.includes('A1') && page.includes('id="lots"') && page.includes('/lot/app-01') && !page.includes('id="A2"') && !page.includes('id="A3"'));
    const all = await get('/follow-up?all=1');
    assert.ok(all.includes('id="A3"') && all.includes('&lt;b&gt;le contrat') && !all.includes('<b>le contrat'));
    assert.ok(!(await get('/follow-up?owner=%3Cscript%3E')).includes('<script>'));
    const targets = JSON.parse(await get('/api/targets'));
    assert.deepEqual(targets.filter((x) => x.kind === 'action').map((x) => [x.target, x.applied]), [['A1', false], ['A2', false], ['A3', true]]);
  } finally { await running.close(); repo.cleanup(); }
});
