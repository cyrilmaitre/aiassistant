import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { formatMerged, makeTrailerIndex, mergedReport, taskInMain } from '../../kit/tools/pm/merged.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { commitAll, LOT_PATH, lotText, makeGitRepo, runGit, writeFiles } from './helpers.mjs';

const BRANCH = 'lot-app-01-sample-lot';
const TASKS = '### [x] T1 — Old\nFait : 2026-12-13\n### [x] T2 — With trailer\nFait : 2026-12-15\n### [x] T3 — Without trailer\nFait : 2026-12-15\n### [ ] T4 — Open\n';

function withRepo(body) {
  const repo = makeGitRepo({ [LOT_PATH]: lotText({ tasks: TASKS }) });
  try {
    writeFiles(repo.root, { 'work.txt': 'x\n' });
    commitAll(repo.root, 'work\n\nLot-Task: app-01/T2\n');
    runGit(repo.root, ['push', '-q', 'origin', 'main']);
    runGit(repo.root, ['fetch', '-q']);
    body(repo);
  } finally { repo.cleanup(); }
}

const reportOf = (root, id) => mergedReport(root, loadRepo(worktreeSource(root)), { onlyId: id })[0];

test('merged: task states yes / ? / no / - from the Lot-Task trailers of origin/main', () => {
  withRepo(({ root }) => {
    const report = reportOf(root, 'app-01');
    assert.deepEqual(report.tasks.map((t) => [t.id, t.inMain]), [['T1', '?'], ['T2', 'yes'], ['T3', 'no'], ['T4', '-']]);
    assert.equal(report.warnings.length, 1);
    assert.match(report.warnings[0], /app-01#T3 is \[x\] but no commit/);
  });
});

test('merged: the trailer index reads the log once and answers from the cache', () => {
  withRepo(({ root }) => {
    const index = makeTrailerIndex(root);
    assert.equal(index.has('app-01', 'T2'), true);
    runGit(root, ['update-ref', '-d', 'refs/remotes/origin/main']);
    assert.equal(index.has('app-01', 'T2'), true, 'cached after the first read');
    assert.equal(index.has('app-01', 'T3'), false);
  });
});

test('merged: a done task before the start date without trailer is "?", after it is "no"', () => {
  const lot = { header: { id: 'app-01' } };
  const trailers = { has: () => false };
  assert.equal(taskInMain(lot, { id: 'T1', state: 'x', info: { done: '2026-12-13' } }, trailers), '?');
  assert.equal(taskInMain(lot, { id: 'T1', state: 'x', info: { done: '2026-12-14' } }, trailers), 'no');
  assert.equal(taskInMain(lot, { id: 'T1', state: '~', info: {} }, trailers), '-');
});

test('merged: branch merged or not, with the number of commits ahead; missing branch', () => {
  withRepo(({ root }) => {
    runGit(root, ['branch', BRANCH]);
    assert.deepEqual(reportOf(root, 'app-01').branches, [{ name: BRANCH, exists: true, merged: true, ahead: 0 }]);
    runGit(root, ['checkout', '-q', BRANCH]);
    writeFiles(root, { 'a.txt': '1\n' });
    commitAll(root, 'one');
    writeFiles(root, { 'b.txt': '2\n' });
    commitAll(root, 'two');
    runGit(root, ['checkout', '-q', 'main']);
    assert.deepEqual(reportOf(root, 'app-01').branches, [{ name: BRANCH, exists: true, merged: false, ahead: 2 }]);
    runGit(root, ['branch', '-D', '-q', BRANCH]);
    assert.equal(reportOf(root, 'app-01').branches[0].exists, false);
  });
});

test('merged: formatted lines and unknown id', () => {
  withRepo(({ root }) => {
    const lines = formatMerged(mergedReport(root, loadRepo(worktreeSource(root))));
    assert.equal(lines[0], 'app-01 (planned)');
    assert.ok(lines.includes('  T2 [x] in main: yes'));
    assert.deepEqual(mergedReport(root, loadRepo(worktreeSource(root)), { onlyId: 'app-77' }), []);
  });
});
