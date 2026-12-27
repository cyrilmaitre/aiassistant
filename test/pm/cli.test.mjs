import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LOT_PATH, lotText, makeGitRepo, makePmFolder, runGit, writeFiles } from './helpers.mjs';

const PM = fileURLToPath(new URL('../../kit/tools/pm.mjs', import.meta.url));
const pm = (root, args, input = '') => spawnSync('node', [PM, ...args, '--root', root], { encoding: 'utf8', input });

test('cli: index prints the generated file and --write writes it', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    const shown = pm(repo.root, ['index']);
    assert.equal(shown.status, 0, shown.stderr);
    assert.match(shown.stdout, /\| \[app-01\]\(lots\/lot-app-01-sample-lot\.md\) \| Sample \|/);
    assert.equal(existsSync(join(repo.root, 'assets/LOTS.md')), false);
    assert.equal(pm(repo.root, ['index', '--write']).status, 0);
    assert.match(readFileSync(join(repo.root, 'assets/LOTS.md'), 'utf8'), /ne pas modifier/);
  } finally { repo.cleanup(); }
});

test('cli: index refuses to run when pm check has errors', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText({ header: { status: 'bogus' } }) });
  try {
    const run = pm(repo.root, ['index']);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /invalid status: bogus/);
  } finally { repo.cleanup(); }
});

test('cli: merged prints the report, answers check reads the standard input', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    const merged = pm(repo.root, ['merged', 'app-01']);
    assert.match(merged.stdout, /^app-01 \(planned\)/);
    assert.equal(pm(repo.root, ['merged', 'app-77']).status, 1);
    const block = '=== Réponses du PO — 2026-12-14 08:12 — origin/main abc1234 ===\n>>> remarque app-01\n| Fine.\n=== fin ===\n';
    const ok = pm(repo.root, ['answers', 'check', '--ref', 'origin/main'], block);
    assert.equal(ok.status, 0, ok.stdout);
    assert.match(ok.stdout, /1 entry: 0 error\(s\)/);
    const bad = pm(repo.root, ['answers', 'check'], block.replace('app-01', 'app-99'));
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /unknown lot: app-99/);
  } finally { repo.cleanup(); }
});

test('cli: new, new-idea, sync and push work in a PM folder and refuse elsewhere', () => {
  const repo = makePmFolder({});
  try {
    const made = pm(repo.pm, ['new', 'pm', 'sample-tool']);
    assert.equal(made.status, 0, made.stderr);
    assert.match(made.stdout, /created and pushed assets\/lots\/lot-pm-01-sample-tool\.md/);
    assert.equal(pm(repo.pm, ['new-idea', 'An idea']).status, 0);
    assert.equal(pm(repo.pm, ['sync']).status, 0);
    assert.match(pm(repo.pm, ['push']).stdout, /nothing to push/);
    runGit(repo.pm, ['checkout', '-q', '-b', 'topic']);
    const refused = pm(repo.pm, ['new', 'pm', 'other-tool']);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /detached HEAD/);
    assert.equal(pm(repo.pm, ['bogus']).status, 1);
    writeFiles(repo.pm, {});
  } finally { repo.cleanup(); }
});

test('cli: index cuts a long waits text and shows the French status label', () => {
  const waits = `"${'attend une décision très longue du PO sur le rythme '.repeat(4).trim()}"`;
  const repo = makeGitRepo({ [LOT_PATH]: lotText({ header: { waits, status: 'in_progress' } }) });
  try {
    const shown = pm(repo.root, ['index']).stdout;
    const row = shown.split('\n').find((l) => l.includes('[app-01]'));
    assert.match(row, / … \| en cours \|$/);
    assert.ok(!row.includes('in_progress'));
    assert.ok(row.split('|')[3].length < 100, row);
  } finally { repo.cleanup(); }
});
