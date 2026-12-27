import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkBranch } from '../../kit/tools/pm/branch.mjs';
import { runCheck } from '../../kit/tools/pm/check.mjs';
import { Problems } from '../../kit/tools/pm/problems.mjs';
import { commitAll, errorsOf, LOT_PATH, lotText, makeGitRepo, runGit, writeFiles } from './helpers.mjs';

const BRANCH = 'lot-app-01-sample-lot';
const messages = (problems) => problems.items.map((p) => `${p.level} ${p.file}:${p.line} ${p.message}`);
const check = (root, options = {}) => messages(runCheck({ root, ...options }).problems);

function withRepo(files, body) {
  const repo = makeGitRepo(files);
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

test('never reused: a task and a question deleted since origin/main are errors', () => {
  const questions = '### Q1 — A\nType : question · Tâche : lot\nRecommandation : x\n';
  const full = lotText({ questions });
  withRepo({ [LOT_PATH]: full }, ({ root }) => {
    assert.deepEqual(errorsOf(check(root)), [], 'unchanged file passes');
    writeFiles(root, { [LOT_PATH]: lotText({ tasks: '### [ ] F1 — Final\n' }) });
    const errors = errorsOf(check(root));
    assert.ok(errors.some((l) => /task T1 exists on origin\/main and must not be deleted/.test(l)));
    assert.ok(errors.some((l) => /question Q1 exists on origin\/main and must not be deleted/.test(l)));
  });
});

test('never reused: adding ids and cancelling a task pass; a deleted lot file is an error', () => {
  withRepo({ [LOT_PATH]: lotText() }, ({ root }) => {
    writeFiles(root, { [LOT_PATH]: lotText({ tasks: '### [-] T1 — First\nAnnulée : 2026-12-14, no\n### [ ] T2 — New\n### [ ] F1 — Final\n' }) });
    assert.deepEqual(errorsOf(check(root)), []);
    runGit(root, ['rm', '-q', '-f', LOT_PATH]);
    assert.ok(errorsOf(check(root)).some((l) => /lot file exists on origin\/main and must not be deleted/.test(l)));
  });
});

test('never reused: a file that is not on origin/main is skipped silently', () => {
  withRepo({}, ({ root }) => {
    writeFiles(root, { [LOT_PATH]: lotText() });
    assert.deepEqual(check(root).filter((l) => /main/.test(l)), []);
  });
});

test('never reused: a deleted idea is an error', () => {
  const ideas = (n) => Array.from({ length: n }, (_, i) => `### ${i + 1} — I\nDate : 2026-12-13 · Statut : à étudier\nText.\n`).join('');
  withRepo({ 'assets/IDEAS.md': ideas(2) }, ({ root }) => {
    assert.deepEqual(errorsOf(check(root)), []);
    writeFiles(root, { 'assets/IDEAS.md': ideas(1) });
    assert.ok(errorsOf(check(root)).some((l) => /idea 2 exists on origin\/main/.test(l)));
  });
});

const DONE_TASKS = '### [x] T1 — A\nFait : 2026-12-13\n### [x] F1 — Final\nFait : 2026-12-13\n';
const doneLot = (extra = {}) => lotText({ header: { status: 'done', done: '2026-12-13', ...extra.header }, tasks: DONE_TASKS, questions: extra.questions });

test('done lot: merged branch passes', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['branch', BRANCH]);
    writeFiles(root, { [LOT_PATH]: doneLot() });
    assert.deepEqual(errorsOf(check(root)), []);
  });
});

test('done lot: a missing branch ref is an error', () => {
  withRepo({}, ({ root }) => {
    writeFiles(root, { [LOT_PATH]: doneLot() });
    assert.ok(errorsOf(check(root)).some((l) => /branch lot-app-01-sample-lot does not exist/.test(l)));
  });
});

test('done lot: a branch not merged into origin/main is an error', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['checkout', '-q', '-b', BRANCH]);
    writeFiles(root, { 'extra.txt': 'work\n' });
    commitAll(root, 'work on the branch');
    runGit(root, ['checkout', '-q', 'main']);
    writeFiles(root, { [LOT_PATH]: doneLot() });
    assert.ok(errorsOf(check(root)).some((l) => /is not merged into origin\/main/.test(l)));
  });
});

test('done lot: unfinished tasks and open questions are errors', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['branch', BRANCH]);
    const open = '### Q1 — A\nType : question · Tâche : lot\nRecommandation : x\n';
    writeFiles(root, { [LOT_PATH]: lotText({ header: { status: 'done', done: '2026-12-13' }, questions: open }) });
    const errors = errorsOf(check(root));
    assert.ok(errors.some((l) => /task T1 is not finished/.test(l)));
    assert.ok(errors.some((l) => /question Q1 is still open/.test(l)));
  });
});

test('--ref reads the files from a git ref, not from the working tree', () => {
  withRepo({ [LOT_PATH]: lotText() }, ({ root }) => {
    writeFiles(root, { [LOT_PATH]: lotText({ header: { status: 'bogus' } }) });
    assert.ok(errorsOf(check(root)).some((l) => /invalid status: bogus/.test(l)));
    assert.deepEqual(errorsOf(check(root, { ref: 'origin/main' })), []);
  });
});

function branchProblems(root) {
  const problems = new Problems();
  checkBranch(root, problems);
  return messages(problems);
}

test('--branch: a change outside the whitelist passes', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['checkout', '-q', '-b', 'some-feature']);
    writeFiles(root, { 'apps/x.ts': 'x\n', 'assets/GDD.md': 'x\n' });
    commitAll(root, 'feature');
    assert.deepEqual(errorsOf(branchProblems(root)), []);
  });
});

test('--branch: committed, uncommitted and untracked whitelist changes are errors', () => {
  withRepo({ 'assets/IDEAS-archive.md': 'p\n', 'assets/lots/lot-01.md': 'a\n' }, ({ root }) => {
    runGit(root, ['checkout', '-q', '-b', 'some-feature']);
    writeFiles(root, { 'assets/IDEAS-archive.md': 'changed\n' });
    commitAll(root, 'touch the ideas');
    writeFiles(root, { 'assets/lots/lot-01.md': 'edited\n', 'assets/IDEAS.md': 'new\n', 'assets/LOTS.md': 'new\n', 'assets/fixes/fix-01-a-b.md': 'new\n' });
    const errors = errorsOf(branchProblems(root));
    for (const file of ['IDEAS-archive.md', 'lots/lot-01.md', 'IDEAS.md', 'LOTS.md', 'fixes/fix-01-a-b.md']) {
      assert.ok(errors.some((l) => l.includes(`assets/${file}`)), `missing error for ${file}`);
    }
  });
});

test('--branch: no branch is exempt, not even the one that built the tool', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['checkout', '-q', '-b', 'lot-pm-01-md-lots-page']);
    writeFiles(root, { 'assets/lots/README.md': 'spec\n' });
    commitAll(root, 'spec');
    const errors = errorsOf(branchProblems(root));
    assert.ok(errors.some((l) => l.includes('assets/lots/README.md') && /a lot branch must not change this file/.test(l)));
  });
});

const IDEA = (n) => `### ${n} — I\nDate : 2026-12-13 · Statut : à étudier\nText.\n`;
const OTHER_LOT = 'assets/lots/lot-app-02-other.md';
const otherLot = () => lotText({ header: { id: 'app-02', name: 'lot-app-02-other', branches: '[lot-app-02-other]' }, title: '# Lot app-02 — Other' });

function branchBehindMain(root) {
  runGit(root, ['branch', 'behind']);
  writeFiles(root, { [OTHER_LOT]: otherLot(), [LOT_PATH]: lotText({ tasks: '### [ ] T1 — First\n### [ ] T2 — Added on main\n### [ ] F1 — Final\n' }), 'assets/IDEAS.md': IDEA(1) + IDEA(2) });
  commitAll(root, 'main moves on');
  runGit(root, ['push', '-q', 'origin', 'main']);
  runGit(root, ['fetch', '-q', 'origin']);
  runGit(root, ['checkout', '-q', 'behind']);
}

test('never reused: a branch behind main is not blamed for what main added since', () => {
  withRepo({ [LOT_PATH]: lotText(), 'assets/IDEAS.md': IDEA(1) }, ({ root }) => {
    branchBehindMain(root);
    assert.deepEqual(errorsOf(check(root)), [], 'working tree');
    assert.deepEqual(errorsOf(check(root, { ref: 'behind' })), [], '--ref');
  });
});

test('never reused: a branch behind main still errors on what it deletes from the merge-base', () => {
  withRepo({ [LOT_PATH]: lotText() }, ({ root }) => {
    runGit(root, ['checkout', '-q', '-b', 'deleter']);
    runGit(root, ['rm', '-q', '-f', LOT_PATH]);
    commitAll(root, 'delete the lot');
    runGit(root, ['checkout', '-q', 'main']);
    writeFiles(root, { [OTHER_LOT]: otherLot() });
    commitAll(root, 'main moves on');
    runGit(root, ['push', '-q', 'origin', 'main']);
    runGit(root, ['fetch', '-q', 'origin']);
    const errors = errorsOf(check(root, { ref: 'deleter' }));
    assert.ok(errors.some((l) => /app-01-sample-lot.md:1 lot file exists on origin\/main and must not be deleted/.test(l)));
    assert.ok(!errors.some((l) => /app-02/.test(l)));
  });
});

const READY = /every task finished and every branch merged: set status: done/;
const inProgress = (tasks) => lotText({ header: { status: 'in_progress' }, tasks, questions: 'Aucune question ouverte.\n' });

test('not closed: finished tasks and a merged branch warn to set status done', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['branch', BRANCH]);
    writeFiles(root, { [LOT_PATH]: inProgress(DONE_TASKS) });
    assert.ok(check(root).some((l) => READY.test(l)));
    writeFiles(root, { [LOT_PATH]: inProgress('### [x] T1 — A\nFait : 2026-12-13\n### [ ] F1 — Final\n') });
    assert.ok(!check(root).some((l) => READY.test(l)), 'an unfinished task: no warning');
  });
});

test('not closed: no warning while the branch is not merged', () => {
  withRepo({}, ({ root }) => {
    runGit(root, ['checkout', '-q', '-b', BRANCH]);
    writeFiles(root, { 'extra.txt': 'work\n' });
    commitAll(root, 'work on the branch');
    runGit(root, ['checkout', '-q', 'main']);
    writeFiles(root, { [LOT_PATH]: inProgress(DONE_TASKS) });
    assert.ok(!check(root).some((l) => READY.test(l)));
  });
});
