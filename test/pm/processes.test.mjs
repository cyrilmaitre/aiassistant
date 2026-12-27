// The processes: steps and marks, modes, runs, dates, and what the page and the mail show.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { newsOf } from '../../kit/tools/mail/digest.mjs';
import { listCards } from '../../kit/tools/pm/cardcommands.mjs';
import { readCards } from '../../kit/tools/pm/cards.mjs';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { mustAsk, nextDate, processOf } from '../../kit/tools/pm/processes.mjs';
import { processCommand } from '../../kit/tools/pm/processcommand.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { checkFiles, commitAll, errorsOf, makeGitRepo, makePmFolder, originFile, pushFromOtherClone, runGit, writeFiles } from './helpers.mjs';

const PATH = 'assets/cards/processes/access-review.md';
const STEPS = '1. Exporter la liste.\n2. [allowed] Écrire le fichier.\n   Suite.\n3. [stop] Envoyer <b>la liste</b>.\n';
const card = ({ mode = 'guided', more = '', steps = STEPS, runs = '' } = {}) => `---\nname: access-review\ntitle: Revue des accès\nmode: ${mode}\n${more}checked: 2026-01-01\n---\nPourquoi.\n\n## Étapes\n${steps}${runs ? `\n## Passages\n${runs}` : ''}`;
const DATED = 'every: month\nnext: 2026-01-31\n';
const lines = (options) => checkFiles({ [PATH]: card(options) });
const errors = (options) => errorsOf(lines(options)).join('\n');

test('processes: right files pass; each wrong value is named', () => {
  assert.equal(errors({ more: DATED, runs: '- 2026-01-02 — fait — 2 écarts — envoyé\n- 2025-12-02 — échec\n' }), '');
  assert.match(errors({ mode: 'free' }), /mode must be one of draft, guided, alone/);
  assert.match(errors({ more: 'every: day\n' }), /every must be one of/);
  assert.match(errors({ more: 'every: constructor\n' }), /every must be one of/);
  assert.match(errors({ more: 'next: demain\n' }), /next must be a date/);
  assert.match(errors({ more: 'owner: nobody\n' }), /unknown person nobody/);
  assert.match(errors({ steps: 'Faire.\n' }), /needs a section "## Étapes" with numbered steps/);
  assert.match(errors({ steps: '1. [Stop] Envoyer.\n' }), /access-review\.md:10 write \[stop\] in lowercase/);
  assert.match(errors({ steps: 'Tout : [stop]\n1. Envoyer.\n' }), /before the first step/);
  assert.match(errors({ runs: '- hier — fait\n' }), /malformed run/);
  assert.match(errors({ runs: '- 2026-01-02 — en cours\n- 2026-01-01 — en cours\n' }), /only one run may be open/);
  assert.match(errors({ runs: '- 2026-01-02 — fait — password: abc\n' }), /not allowed in a card/);
  assert.match(errorsOf(checkFiles({ [PATH]: card().replace('mode: guided\n', '') })).join(), /missing front matter key: mode/);
  assert.match(lines({ mode: 'alone' }).join('\n'), /WARN .*not the ones the PO let run alone/);
});

test('processes: a step is asked according to its mark and the mode; alone without an approval is guided', () => {
  const read = (options) => processOf({ sourceText: card(options), data: { mode: options.mode, approved: options.approved } });
  const guided = read({ mode: 'guided' });
  assert.deepEqual(guided.steps.map((s) => mustAsk(s, guided.mode)), [false, true, true]);
  assert.ok(guided.steps[1].text.endsWith('Suite.'));
  assert.equal(read({ mode: 'alone' }).mode, 'guided');
  const alone = read({ mode: 'alone', approved: guided.fp });
  assert.equal(alone.mode, 'alone');
  assert.deepEqual(alone.steps.map((s) => mustAsk(s, alone.mode)), [false, false, true]);
  assert.equal(read({ mode: 'alone', approved: guided.fp, steps: STEPS.replace('[stop]', '[allowed]') }).mode, 'guided', 'a mark that changes is a change');
  assert.equal(read({ mode: 'alone', approved: guided.fp, runs: '- 2026-01-02 — fait\n' }).mode, 'alone', 'a run is not a change');
  const both = read({ mode: 'alone', steps: '1. [allowed] Lire.\n   [stop] Envoyer.\n' });
  assert.equal(mustAsk(both.steps[0], 'alone'), true, 'stop wins');
});

test('processes: the next date', () => {
  assert.equal(nextDate('2026-01-31', 'month', '2026-01-31'), '2026-02-28');
  assert.equal(nextDate('2026-02-28', 'month', '2026-02-20'), '2026-03-31', 'the last day stays the last day');
  assert.equal(nextDate('2026-01-15', 'month', '2026-04-20'), '2026-05-15', 'the missed ones are skipped');
  assert.equal(nextDate('2026-11-30', 'quarter', '2026-11-30'), '2027-02-28');
  assert.equal(nextDate('2028-02-29', 'year', '2028-02-29'), '2029-02-28');
  assert.equal(nextDate('2026-12-28', 'week', '2026-12-28'), '2027-01-04');
});

test('processes: a whole life, from the draft to alone; every change is pushed', () => {
  const repo = makePmFolder({ [PATH]: card({ mode: 'draft', more: DATED }) });
  try {
    const said = [];
    const run = (...args) => processCommand({ root: repo.pm, ref: null, args: ['access-review', ...args], out: (l) => said.push(l), now: new Date(2026, 1, 3) });
    const text = () => originFile(repo, PATH);
    assert.throws(() => run('start'), /has not read this process/);
    assert.throws(() => run('mode', 'alone'), /through the mode guided first/);
    run();
    assert.match(said.at(-1), /DRAFT/);
    run('mode', 'guided');
    assert.throws(() => run('mode', 'guided'), /nothing changes/);
    assert.throws(() => run('mode', 'alone'), /never done guided/);
    assert.throws(() => run('done'), /no run is open/);
    run('start');
    assert.match(said.at(-1), /GUIDED[\s\S]*The run is open[\s\S]*free \| 1\.[\s\S]*ASK {2}\| 2\.[\s\S]*ASK {2}\| 3\./);
    run();
    assert.match(said.at(-1), /OPEN since 2026-02-03: find out/);
    assert.throws(() => run('start'), /already open since 2026-02-03/);
    assert.throws(() => run('mode', 'alone'), /a run is open/);
    run('note', 'étape 3 : attend le PO');
    assert.match(text(), /## Passages\n- 2026-02-03 — en cours — étape 3 : attend le PO\n/);
    assert.throws(() => run('failed'), /say why/);
    assert.throws(() => run('note', 'a\nb'), /single line/);
    assert.throws(() => run('note', 'token: abc'), /not allowed in a card/);
    run('done', 'envoyé');
    assert.match(text(), /- 2026-02-03 — fait — envoyé\n/);
    assert.match(text(), /next: 2026-02-28\nchecked: 2026-02-03\n/);
    run('mode', 'alone');
    assert.match(text(), /mode: alone[\s\S]*approved: [0-9a-f]{8}\n---/);
    run('start');
    assert.match(said.at(-1), /ALONE[\s\S]*free \| 2\.[\s\S]*ASK {2}\| 3\./);
    run('cancelled', 'férié');
    assert.match(text(), /Passages\n- 2026-02-03 — annulé — férié\n- 2026-02-03 — fait/);
    assert.match(text(), /next: 2026-02-28/, 'a cancelled run does not move the date');
    pushFromOtherClone(repo, { [PATH]: text().replace('1. Exporter', '1. Supprimer') });
    run('start');
    assert.match(said.at(-1), /GUIDED[\s\S]*steps changed/);
    run('mode', 'guided');
    assert.ok(!/approved/.test(text()));
    assert.throws(() => processCommand({ root: repo.pm, args: ['other'], out: () => {} }), /unknown process: other/);
    assert.throws(() => run('delete'), /usage/);
  } finally { repo.cleanup(); }
});

test('processes: two agents that start at the same time: only one gets it', () => {
  const repo = makePmFolder({ [PATH]: card() });
  try {
    const hooks = { beforePush: (n) => { if (n === 1) pushFromOtherClone(repo, { [PATH]: card({ runs: '- 2026-02-03 — en cours — autre\n' }) }); } };
    assert.throws(() => processCommand({ root: repo.pm, args: ['access-review', 'start'], out: () => {}, hooks }), /already open since 2026-02-03 \(autre\)/);
    assert.equal(runGit(repo.pm, ['status', '--porcelain']), '');
  } finally { repo.cleanup(); }
});

test('processes: a one-time date goes away once done; a file with CRLF is read', () => {
  const repo = makePmFolder({ [PATH]: card({ more: 'next: 2026-01-31\n' }).replace(/\n/g, '\r\n') });
  try {
    for (const args of [['start'], ['done']]) processCommand({ root: repo.pm, args: ['access-review', ...args], out: () => {}, now: new Date(2026, 0, 31) });
    assert.ok(!/next:/.test(originFile(repo, PATH)) && /— fait/.test(originFile(repo, PATH)));
  } finally { repo.cleanup(); }
});

test('processes: due ones on the page, in the list and in the mail', async () => {
  const repo = makeGitRepo({ [PATH]: card({ more: DATED, runs: '- 2026-01-02 — fait\n' }) });
  let running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  const get = async (path) => (await fetch(`http://127.0.0.1:${running.port}${path}`)).text();
  try {
    const home = await get('/');
    assert.ok(home.includes('Processus à faire') && home.includes('/directory/process/access-review') && home.includes('guidé'));
    const page = await get('/directory/process/access-review');
    assert.ok(page.includes('Envoyer &lt;b&gt;') && page.includes('[stop]') && page.includes('mois'));
    assert.ok((await get('/directory')).includes('Processus'));
    const { cards } = loadRepo(worktreeSource(repo.root));
    assert.deepEqual(newsOf({ cards }, '2026-01-31'), ['Processus à faire : Revue des accès (2026-01-31)']);
    assert.deepEqual(newsOf({ cards }, '2026-01-30'), []);
    const said = [];
    listCards({ root: repo.root, ref: null, args: ['process'], flags: new Set(['late']), values: {}, out: (l) => said.push(l) });
    assert.match(said[0], /access-review — Revue des accès \[guided, 2026-01-31, to do\]/);
    await running.close();
    writeFiles(repo.root, { [PATH]: card({ more: 'next: 2999-01-31\n' }) });
    commitAll(repo.root, 'later');
    runGit(repo.root, ['push', '-q', 'origin', 'main']);
    running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
    assert.ok(!(await get('/')).includes('Processus à faire'));
    assert.equal(readCards(worktreeSource(repo.root)).length, 1);
    assert.ok(readFileSync(join(repo.root, PATH), 'utf8').includes('2999'));
  } finally { await running.close(); repo.cleanup(); }
});
