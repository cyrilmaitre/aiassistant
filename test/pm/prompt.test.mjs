import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readLot } from '../../kit/tools/pm/lot.mjs';
import { Problems } from '../../kit/tools/pm/problems.mjs';
import { AGENTS, readResumeTemplate, readTemplate, renderResumePrompt, renderStartPrompt } from '../../kit/tools/pm/startprompt.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { LOT_PATH, lotText, makeGitRepo } from './helpers.mjs';

const PM = fileURLToPath(new URL('../../kit/tools/pm.mjs', import.meta.url));
const TEMPLATE = readTemplate(worktreeSource('/nonexistent'), '/nonexistent');
const lotWith = (header) => readLot(LOT_PATH, lotText({ header }), new Problems());
const render = (header) => renderStartPrompt(TEMPLATE, lotWith(header));

test('prompt: branch, worktree and pm folder come from the header', () => {
  const text = render({ branches: '[lot-app-01-first, other]', owner: 'vibe' });
  assert.match(text, /lot app-01 — Sample/);
  assert.match(text, /Branche lot-app-01-first, dans le dossier \/work\/sample-app-01 /);
  assert.match(text, /dossier PM \/work\/sample-pm-vibe /);
  assert.ok(text.includes(LOT_PATH));
  assert.doesNotMatch(text, /\{\w+\}/);
});

test('prompt: no branch falls back to the name, other owners to the claude PM folder', () => {
  const text = render({ branches: '[]', owner: 'someone' });
  assert.match(text, /Branche lot-app-01-sample-lot,/);
  assert.match(text, /sample-pm-claude /);
  assert.match(render({ owner: 'claude' }), /sample-pm-claude /);
  assert.doesNotMatch(text, /\{\w+\}/);
});

test('prompt: pm prompt prints it, an unknown id exits 2', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    const ok = spawnSync('node', [PM, 'prompt', 'app-01', '--root', repo.root], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /Branche lot-app-01-sample-lot,/);
    const bad = spawnSync('node', [PM, 'prompt', 'nope', '--root', repo.root], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /unknown lot or fix: nope/);
  } finally { repo.cleanup(); }
});

test('prompt: the lot page holds the escaped prompt in a read-only textarea, closed for a done lot', async () => {
  const done = { id: 'app-02', name: 'lot-app-02-x', status: 'done', done: '2026-12-13' };
  const repo = makeGitRepo({
    [LOT_PATH]: lotText({ header: { title: '"A <b>bold</b> lot"', status: 'in_progress' } }),
    'assets/lots/lot-app-02-x.md': lotText({ header: done, tasks: '### [x] T1 — Done\nFait : 2026-12-13\n### [x] F1 — Final\nFait : 2026-12-13\n', title: '# Lot app-02 — X' }),
  });
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  try {
    const get = async (id) => (await fetch(`http://127.0.0.1:${running.port}/lot/${id}`)).text();
    const open = await get('app-01');
    assert.match(open, /<details open><summary>Prompt de démarrage/);
    assert.match(open, /<textarea id="prompt-text" readonly[^>]*>[^<]*A &lt;b&gt;bold&lt;\/b&gt; lot/);
    assert.ok(open.indexOf('id="start-prompt"') < open.indexOf('id="tasks"'));
    assert.doesNotMatch(await get('app-02'), /<details open><summary>Prompt/);
  } finally { await running.close(); repo.cleanup(); }
});

const otherLotText = (id) => lotText({ header: { id, name: `${id}-x`, title: `"Title ${id}"`, branches: '[]' }, title: `# Lot ${id} — X` });
const otherLot = (id) => readLot(`assets/fixes/${id}-x.md`, otherLotText(id), new Problems());

test('prompt: several lots share one batch branch named after the first, with the batch rules', () => {
  const text = renderStartPrompt(TEMPLATE, [lotWith({ owner: 'vibe' }), otherLot('fix-32'), otherLot('fix-45')]);
  assert.match(text, /orchestrateur des fiches app-01, fix-32, fix-45, traitées ensemble,/);
  assert.match(text, /Branche batch-app-01, dans le dossier \/work\/sample-batch-app-01 /);
  assert.match(text, /Fiches : assets\/lots\/lot-app-01-sample-lot\.md, assets\/fixes\/fix-32-x\.md, assets\/fixes\/fix-45-x\.md\./);
  assert.match(text, /une seule fusion à la fin de l'ensemble/);
  assert.match(text, /sort de l'ensemble/);
  assert.match(text, /`Lot-Task: <id de la fiche>\/Tn`/);
  assert.doesNotMatch(text, /\{\w+\}/);
  assert.doesNotMatch(render({}), /Plusieurs fiches|batch-/);
});

test('prompt: --agent picks the PM folder, not the owner; an unknown agent is an error', () => {
  assert.match(renderStartPrompt(TEMPLATE, lotWith({ owner: 'claude' }), { agent: 'vibe' }), /dossier PM \/work\/sample-pm-vibe /);
  assert.match(renderStartPrompt(TEMPLATE, lotWith({ owner: 'vibe' }), { agent: 'claude' }), /dossier PM \/work\/sample-pm-claude /);
  assert.throws(() => renderStartPrompt(TEMPLATE, lotWith({}), { agent: 'nobody' }), /unknown agent: nobody/);
  assert.deepEqual(Object.keys(AGENTS), ['claude', 'vibe']);
});

test('prompt: the resume prompt asks to reread the journal and the answers, then the start prompt follows', () => {
  const resume = readResumeTemplate(worktreeSource('/nonexistent'), '/nonexistent');
  const text = renderResumePrompt(resume, TEMPLATE, lotWith({ branches: '[lot-app-01-first]' }), { agent: 'vibe' });
  assert.match(text, /^Reprise : /);
  assert.ok(text.includes("contexte est perdu ; c'est le journal de la fiche qui porte l'état du travail"));
  assert.match(text, /relis le journal et les réponses du PO/);
  assert.match(text, /git worktree add \/work\/sample-app-01 lot-app-01-first/);
  assert.match(text, /sample-pm-vibe/);
  assert.ok(text.indexOf('Reprise') < text.indexOf("Tu es l'orchestrateur du lot app-01"));
  assert.doesNotMatch(text, /\{\w+\}/);
});

test('prompt: pm prompt takes several ids, --agent and --resume; any unknown id exits 2', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText(), 'assets/fixes/fix-32-x.md': otherLotText('fix-32') });
  try {
    const run = (...args) => spawnSync('node', [PM, 'prompt', ...args, '--root', repo.root], { encoding: 'utf8' });
    const many = run('app-01', 'fix-32', '--agent', 'vibe');
    assert.equal(many.status, 0, many.stderr);
    assert.match(many.stdout, /Branche batch-app-01,/);
    assert.match(many.stdout, /sample-pm-vibe/);
    assert.match(run('app-01', '--resume').stdout, /^Reprise : /);
    const bad = run('app-01', 'nope', 'fix-99');
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /unknown lot or fix: nope, fix-99/);
    assert.equal(run('app-01', '--agent', 'nobody').status, 1);
    assert.equal(run('app-01', 'app-01').status, 1);
  } finally { repo.cleanup(); }
});

test('prompt: the merge, the lock, the cleaning and the done signal are in the rules', () => {
  const text = render({ branches: '[lot-app-01-first]' });
  for (const part of ['Fusion dans `main` sans demander', '`npm run final` est vert', 'assets/reports/', '« À essayer : »', '`git revert` du commit de fusion, jamais de push forcé',
    'agents.mjs lock app-01', 'agents.mjs unlock app-01', 'agents.mjs done app-01 --note', "c'est `agents` qui fait le ménage", 'git worktree remove /work/sample-app-01',
    'git status --porcelain', 'git rev-list --count origin/lot-app-01-first..HEAD', 'git merge-base --is-ancestor HEAD origin/main', 'jamais `--force`', 'project-rules']) {
    assert.ok(text.includes(part), part);
  }
});

test('prompt: AIASSISTANT_REPO moves the repository, the worktree and the PM folder', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    const env = { ...process.env, AIASSISTANT_REPO: '/srv/other' };
    const { status, stdout, stderr } = spawnSync('node', [PM, 'prompt', 'app-01', '--agent', 'vibe', '--root', repo.root], { encoding: 'utf8', env });
    assert.equal(status, 0, stderr);
    for (const part of ['(dépôt /srv/other)', '/srv/other-app-01 ', '/srv/other-pm-vibe ']) assert.ok(stdout.includes(part), part);
    assert.doesNotMatch(stdout, /\/work\/sample|\{\w+\}/);
  } finally { repo.cleanup(); }
});
