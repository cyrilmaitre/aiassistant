// The installer in throwaway projects: first installation, update, local changes, and the tools it leaves there.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { install, InstallError, withBlock } from '../install.mjs';

const ENV = { ...process.env, AIASSISTANT_CONFIG: '', AIASSISTANT_REPO: '' };
const quiet = () => {};

/** A project whose origin is a bare repository in a folder: no server needed. */
function project(t, files = {}) {
  const base = mkdtempSync(join(tmpdir(), 'aia-install-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, 'demo');
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  execFileSync('git', ['init', '-q', '--bare', '--initial-branch=main', join(base, 'demo.git')]);
  execFileSync('git', ['clone', '-q', join(base, 'demo.git'), root], { stdio: 'ignore' });
  git('config', 'user.name', 't'); git('config', 'user.email', 't@localhost'); git('checkout', '-q', '-B', 'main');
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  const pm = (cwd, args, input) => spawnSync(process.execPath, ['tools/pm.mjs', ...args], { cwd, encoding: 'utf8', env: ENV, input });
  return { base, root, git, pm };
}

test('install: a second run changes nothing; a local change is kept, --force takes the kit', (t) => {
  const { root } = project(t);
  install(root, { name: 'Demo' }, quiet);
  for (const path of ['tools/pm.mjs', '.claude/skills/lots/SKILL.md', 'aiassistant.json', 'AGENTS.md', 'CLAUDE.md']) assert.ok(existsSync(join(root, path)), path);
  const again = install(root, {}, quiet);
  assert.deepEqual([again.created, again.updated, again.removed, again.kept], [[], [], [], []]);
  appendFileSync(join(root, 'tools/pm.mjs'), '// mine\n');
  appendFileSync(join(root, '.claude/skills/project-rules/SKILL.md'), 'mine\n');
  assert.deepEqual(install(root, {}, quiet).kept, ['tools/pm.mjs']);
  assert.deepEqual(install(root, {}, quiet).kept, ['tools/pm.mjs'], 'still known as changed');
  assert.deepEqual(install(root, { force: true }, quiet).updated, ['tools/pm.mjs']);
  assert.match(readFileSync(join(root, '.claude/skills/project-rules/SKILL.md'), 'utf8'), /mine\n$/);
});

test('install: an older file of the kit is updated, one that left the kit is removed', (t) => {
  const { root } = project(t);
  install(root, {}, quiet);
  const lockPath = join(root, 'aiassistant.lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  writeFileSync(join(root, 'tools/old.mjs'), 'same');
  writeFileSync(join(root, 'tools/data.mjs'), 'same');
  const hash = '0967115f2813a3541eaef77de9d9d5773f1c0c04314b0bbfe4ff3b3b1c55b5d5';
  lock.files['tools/old.mjs'] = hash; lock.files['tools/data.mjs'] = hash;
  writeFileSync(lockPath, JSON.stringify(lock));
  const r = install(root, {}, quiet);
  assert.deepEqual([r.updated, r.removed, r.kept], [['tools/data.mjs'], ['tools/old.mjs'], []]);
});

test('install: files of the project are never lost, --dry-run writes nothing, bad targets are refused', (t) => {
  const { base, root } = project(t, { 'AGENTS.md': '# Mine\n\nKeep me.\n', 'CLAUDE.md': 'My rules.\n' });
  const notes = [];
  install(root, { dryRun: true }, quiet);
  assert.ok(!existsSync(join(root, 'aiassistant.json')));
  install(root, {}, (l) => notes.push(l));
  assert.match(readFileSync(join(root, 'AGENTS.md'), 'utf8'), /^# Mine\n\nKeep me\.\n\n<!-- aiassistant:start -->/);
  assert.equal(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), 'My rules.\n');
  assert.ok(notes.some((n) => n.includes('@AGENTS.md')));
  assert.throws(() => install(base, {}, quiet), InstallError);
  assert.throws(() => install(root, { language: 'fr' }, quiet), /exists: edit it/);
  assert.equal(withBlock(withBlock('a\n', 'one'), 'two').match(/aiassistant:start/g).length, 1);
});

for (const [language, words] of Object.entries({
  en: { prompt: /^You are the orchestrator of lot app-01/, answer: 'Answer (PO', go: 'Answers of the PO', end: 'end' },
  fr: { prompt: /^Tu es l'orchestrateur du lot app-01/, answer: 'Réponse (PO', go: 'Réponses du PO', end: 'fin' },
})) {
  test(`installed project (${language}): setup, new lot, idea, index, push, prompt and answers, with a folder as origin`, (t) => {
    const { base, root, git, pm } = project(t);
    install(root, { name: 'Demo', language, final: 'make check' }, quiet);
    git('add', '-A'); git('commit', '-q', '-m', 'install'); git('push', '-q', 'origin', 'main'); git('fetch', '-q');
    const ok = (cwd, args, input) => { const r = pm(cwd, args, input); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}${r.stdout}`); return r.stdout; };
    ok(root, ['setup']);
    const folder = join(base, 'demo-pm-claude');
    ok(folder, ['new', 'app', 'first-screen']);
    ok(folder, ['new', 'fix', 'broken-link']);
    ok(folder, ['new-idea', 'A dark theme']);
    ok(folder, ['check']);
    ok(folder, ['index', '--write']);
    execFileSync('git', ['-C', folder, 'add', '-A']); execFileSync('git', ['-C', folder, 'commit', '-q', '-m', 'index']);
    assert.match(ok(folder, ['push']), /pushed 1 commit/);
    const prompt = ok(folder, ['prompt', 'app-01']);
    assert.match(prompt, words.prompt);
    assert.ok(prompt.includes('make check') && prompt.includes('demo-app-01') && !/\{\w+\}/.test(prompt));
    ok(folder, ['answers', 'check'], `=== ${words.go} — 2026-01-14 08:12 — origin/main abc1234 ===\n>>> ${language === 'fr' ? 'remarque' : 'remark'} app-01\n| ok\n=== ${words.end} ===\n`);
    assert.notEqual(pm(folder, ['new', 'fix', 'x']).status, 0, 'a description has two words at least');
    assert.notEqual(pm(root, ['new', 'fix', 'other-thing']).status, 0, 'refused outside a PM folder');
  });
}
