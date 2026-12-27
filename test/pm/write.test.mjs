import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertNameFree, newLot, renderNewFile, validateNewArgs } from '../../kit/tools/pm/newlot.mjs';
import { newIdea } from '../../kit/tools/pm/newidea.mjs';
import { pushPm } from '../../kit/tools/pm/push.mjs';
import { sync } from '../../kit/tools/pm/pmfolder.mjs';
import { runCheck } from '../../kit/tools/pm/check.mjs';
import { infoLabel, vocab } from '../../kit/tools/pm/vocab.mjs';
import { commitAll, errorsOf, LOT_PATH, lotText, makePmFolder, originFile, originFiles, pushFromOtherClone, runGit, writeFiles } from './helpers.mjs';

const NOW = new Date(2026, 11, 14, 10, 0, 0);

function withPm(files, body) {
  const repo = makePmFolder(files);
  try { body(repo); } finally { repo.cleanup(); }
}

const messageOf = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

test('new: creates the next lot file, passes pm check, and pushes it to main', () => {
  withPm({ [LOT_PATH]: lotText() }, (repo) => {
    const made = newLot(repo.pm, 'app', 'second-thing', { now: NOW });
    assert.equal(made.path, 'assets/lots/lot-app-02-second-thing.md');
    assert.ok(originFiles(repo, 'assets/lots').includes('assets/lots/lot-app-02-second-thing.md'));
    const text = originFile(repo, made.path);
    assert.match(text, /status: planned/);
    assert.match(text, /created: 2026-12-14/);
    assert.deepEqual(errorsOf(runCheck({ root: repo.pm }).problems.items.map((p) => `${p.level} ${p.file}:${p.line} ${p.message}`)), []);
  });
});

test('new: the template carries the end tasks of every type and passes pm check', () => {
  const expected = { app: 2, admin: 2, fix: 2 };
  for (const [type, count] of Object.entries(expected)) {
    withPm({}, (repo) => {
      const made = newLot(repo.pm, type, 'sample-item', { now: NOW });
      const text = originFile(repo, made.path);
      assert.equal((text.match(/^### \[ \] F\d+ — /gm) ?? []).length, count, type);
      assert.match(made.path, type === 'fix' ? /assets\/fixes\/fix-01-sample-item\.md$/ : new RegExp(`lot-${type}-01-sample-item`));
    });
  }
});

test('new: the number is the highest on origin/main and on every remote branch, plus one', () => {
  withPm({ [LOT_PATH]: lotText() }, (repo) => {
    const other = pushFromOtherClone(repo, { 'assets/lots/lot-app-04-on-main.md': 'x\n' });
    runGit(repo.pm, ['fetch', '-q']);
    // a branch pushed by someone else holds number 09
    runGit(repo.base + '/other', ['checkout', '-q', '-b', 'side']);
    writeFiles(repo.base + '/other', { 'assets/lots/lot-app-09-on-a-branch.md': 'x\n' });
    commitAll(repo.base + '/other', 'branch work');
    runGit(repo.base + '/other', ['push', '-q', 'origin', 'side']);
    const made = newLot(repo.pm, 'app', 'after-the-branch', { now: NOW });
    assert.equal(made.id, 'app-10');
    assert.equal(other, undefined);
  });
});

test('new: refuses a bad type, a bad description, a branch HEAD and a dirty folder', () => {
  assert.match(messageOf(() => validateNewArgs('zzz', 'two-words')), /unknown type/);
  for (const bad of ['single', 'Upper-case', 'a-b-c-d-e', 'with space', undefined]) {
    assert.match(messageOf(() => validateNewArgs('app', bad)), /2 to 4 lowercase English words/, String(bad));
  }
  assert.equal(messageOf(() => validateNewArgs('fix', 'two-words')), null);
  withPm({}, (repo) => {
    writeFiles(repo.pm, { 'dirty.txt': 'x\n' });
    assert.match(messageOf(() => newLot(repo.pm, 'app', 'two-words')), /uncommitted changes/);
    runGit(repo.pm, ['checkout', '-q', '-b', 'topic', 'origin/main']);
    assert.match(messageOf(() => newLot(repo.pm, 'app', 'two-words')), /PM folder \(detached HEAD/);
  });
});

test('new: a name that already exists on a branch is refused', () => {
  withPm({}, (repo) => {
    pushFromOtherClone(repo, { 'assets/lots/lot-app-01-taken-name.md': 'x\n' });
    runGit(repo.pm, ['fetch', '-q']);
    assert.match(messageOf(() => assertNameFree(repo.pm, 'assets/lots', 'lot-app-01-taken-name.md')), /already exists/);
    assert.equal(messageOf(() => assertNameFree(repo.pm, 'assets/lots', 'lot-app-02-free-name.md')), null);
  });
});

test('new: a rejected push (someone pushed first) is retried with the next number', () => {
  withPm({}, (repo) => {
    const made = newLot(repo.pm, 'app', 'my-lot', {
      now: NOW,
      hooks: { beforePush: (attempt) => { if (attempt === 1) pushFromOtherClone(repo, { 'assets/lots/lot-app-01-concurrent-one.md': 'x\n' }); } },
    });
    assert.equal(made.id, 'app-02');
    const names = originFiles(repo, 'assets/lots');
    assert.ok(names.includes('assets/lots/lot-app-01-concurrent-one.md') && names.includes('assets/lots/lot-app-02-my-lot.md'));
  });
});

test('new: gives up with a clear error after 3 rejected pushes', () => {
  withPm({}, (repo) => {
    let n = 0;
    const message = messageOf(() => newLot(repo.pm, 'app', 'my-lot', {
      now: NOW, hooks: { beforePush: () => { n += 1; pushFromOtherClone(repo, { [`assets/lots/lot-app-0${n}-race.md`]: 'x\n' }); } },
    }));
    assert.match(message, /rejected 3 times/);
    assert.equal(n, 3);
  });
});

test('new-idea: appends the next number and pushes; old table files count for the number', () => {
  const table = '| # | Date |\n|---|---|\n| 12 | 2026-12-01 |\n| 57 | 2026-12-02 |\n';
  const ideas = '# Idées\n\n### 3 — Old idea\nDate : 2026-12-13 · Statut : à étudier\nText.\n';
  withPm({ 'assets/IDEAS.md': ideas, 'assets/IDEAS-TREATED.md': table }, (repo) => {
    const made = newIdea(repo.pm, 'A sound when an export is ready', { now: NOW });
    assert.equal(made.number, 58);
    const text = originFile(repo, 'assets/IDEAS.md');
    assert.ok(text.includes(`### 58 — A sound when an export is ready\nDate : 2026-12-14 · ${infoLabel(vocab.ideaInfoKeys, 'status')} : ${vocab.ideaStatuses.toStudy}`));
    assert.deepEqual(errorsOf(runCheck({ root: repo.pm }).problems.items.map((p) => `${p.level} ${p.file}:${p.line} ${p.message}`)), []);
  });
});

test('new-idea: creates the file when missing, refuses an old table IDEAS.md, retries a rejected push', () => {
  withPm({}, (repo) => {
    assert.equal(newIdea(repo.pm, 'First idea', { now: NOW }).number, 1);
    const second = newIdea(repo.pm, 'Second idea', {
      now: NOW, hooks: { beforePush: (a) => { if (a === 1) pushFromOtherClone(repo, { 'assets/IDEAS.md': `${originFile(repo, 'assets/IDEAS.md')}\n### 2 — Concurrent\nDate : 2026-12-14 · Statut : à étudier\nT.\n` }); } },
    });
    assert.equal(second.number, 3);
  });
  withPm({ 'assets/IDEAS.md': '| # | Date |\n|---|---|\n| 1 | x |\n' }, (repo) => {
    assert.match(messageOf(() => newIdea(repo.pm, 'Idea')), /not in the format of the ideas/);
    assert.match(messageOf(() => newIdea(repo.pm, '  ')), /non-empty single line/);
  });
});

test('sync: rebases the detached HEAD on origin/main; refuses on a branch', () => {
  withPm({}, (repo) => {
    pushFromOtherClone(repo, { 'assets/lots/note.txt': 'new\n' });
    sync(repo.pm);
    assert.equal(runGit(repo.pm, ['rev-parse', 'HEAD']).trim(), runGit(repo.pm, ['rev-parse', 'origin/main']).trim());
    runGit(repo.pm, ['checkout', '-q', '-b', 'topic']);
    assert.match(messageOf(() => sync(repo.pm)), /detached HEAD/);
  });
});

const IDEA = (n) => `### ${n} — Idea\nDate : 2026-12-14 · Statut : à étudier\nText.\n`;

test('push: pushes whitelisted commits that pass pm check', () => {
  withPm({}, (repo) => {
    writeFiles(repo.pm, { 'assets/IDEAS.md': IDEA(1) });
    commitAll(repo.pm, 'add an idea');
    assert.equal(pushPm(repo.pm), 1);
    assert.match(originFile(repo, 'assets/IDEAS.md'), /### 1 — Idea/);
    assert.equal(pushPm(repo.pm), 0, 'nothing left to push');
  });
});

test('push: a file outside the whitelist is refused and nothing is pushed', () => {
  withPm({}, (repo) => {
    writeFiles(repo.pm, { 'assets/IDEAS.md': IDEA(1), 'apps/client/x.ts': 'x\n' });
    commitAll(repo.pm, 'mixed');
    assert.match(messageOf(() => pushPm(repo.pm)), /outside the whitelist: apps\/client\/x\.ts/);
    assert.equal(originFiles(repo, 'assets').includes('assets/IDEAS.md'), false);
  });
});

test('push: a pm check error is refused', () => {
  withPm({}, (repo) => {
    writeFiles(repo.pm, { 'assets/IDEAS.md': '### 1 — Idea\nDate : 2026-12-14 · Statut : nonsense\nText.\n' });
    commitAll(repo.pm, 'bad status');
    assert.match(messageOf(() => pushPm(repo.pm)), /pm check found 1 error/);
    assert.equal(originFiles(repo, 'assets').includes('assets/IDEAS.md'), false);
  });
});

test('push: a rejected push is retried after a new sync', () => {
  withPm({}, (repo) => {
    writeFiles(repo.pm, { 'assets/IDEAS.md': IDEA(1) });
    commitAll(repo.pm, 'add an idea');
    assert.equal(pushPm(repo.pm, { beforePush: (a) => { if (a === 1) pushFromOtherClone(repo, { 'assets/PROGRESS.md': 'p\n' }); } }), 1);
    assert.ok(originFiles(repo, 'assets').includes('assets/PROGRESS.md') && originFiles(repo, 'assets').includes('assets/IDEAS.md'));
  });
});

test('renderNewFile: pure template output is stable', () => {
  const file = renderNewFile({ type: 'art', index: 3, description: 'new-icons', today: '2026-12-14' });
  assert.equal(file.id, 'art-03');
  assert.match(file.text, /^---\nid: art-03\nname: lot-art-03-new-icons\ntitle: New icons\n/);
});

test('new: a local commit ahead of origin/main is refused and nothing reaches origin', () => {
  withPm({}, (repo) => {
    writeFiles(repo.pm, { 'src.txt': 'evil\n' });
    commitAll(repo.pm, 'source change');
    assert.match(messageOf(() => newLot(repo.pm, 'app', 'second-thing', { now: NOW })), /local commits ahead.*pm push/);
    assert.match(messageOf(() => newIdea(repo.pm, 'An idea', { now: NOW })) ?? '', /local commits ahead/);
    assert.throws(() => originFile(repo, 'src.txt'));
    assert.equal(originFiles(repo, 'assets').length, 0);
  });
});

test('new: a whitelist violation appearing before the push is refused (also in retries)', () => {
  withPm({}, (repo) => {
    const message = messageOf(() => newLot(repo.pm, 'app', 'second-thing', {
      now: NOW,
      hooks: { beforePush: () => { writeFiles(repo.pm, { 'src.txt': 'x\n' }); commitAll(repo.pm, 'sneaky'); } },
    }));
    assert.match(message, /outside the whitelist: src\.txt/);
    assert.throws(() => originFile(repo, 'src.txt'));
  });
});
