import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { blockFormat, checkAnswers } from '../../kit/tools/pm/answers.mjs';
import { createBlockFormat, fingerprint, sha256Hex } from '../../kit/tools/pm/answers-format.mjs';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { rmSync } from 'node:fs';
import { LOT_PATH, lotText, makeGitRepo, tmpDir, writeFiles } from './helpers.mjs';
import { vocab } from '../../kit/tools/pm/vocab.mjs';

const QUESTIONS = '### Q1 — Colour\nType : question · Tâche : lot\nContext.\nRecommandation : blue.\n\n### Q2 — Merge\nType : fusion · Tâche : lot · Branche : b\nRecommandation : go.\n\n### Q3 — Done\nType : question · Tâche : lot\nRecommandation : x\nRéponse (PO 2026-12-13) : ok\n';
const LOT = lotText({ header: { po_test: 'todo' }, questions: QUESTIONS, extra: '## Ce que le PO doit pouvoir essayer\nTry it.\n' });
const IDEAS = '### 5 — An idea\nDate : 2026-12-13 · Statut : proposée\nText.\n';

function withRepo(body) {
  const root = tmpDir();
  try {
    writeFiles(root, { [LOT_PATH]: LOT, 'assets/IDEAS.md': IDEAS });
    const repo = loadRepo(worktreeSource(root));
    body(repo, root);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const fp = (repo, id) => fingerprint(repo.lots[0].questions.find((q) => q.id === id).sourceText);

function block(entries) {
  return blockFormat.formatBlock({ date: '2026-12-14 08:12', ref: 'origin/main', commit: 'c07e5ca', entries });
}

test('sha256 and fingerprint: the pure JS code equals node crypto', () => {
  for (const text of ['', 'abc', 'é'.repeat(100), 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000)]) {
    assert.equal(sha256Hex(text), createHash('sha256').update(text).digest('hex'));
  }
  assert.equal(fingerprint('a  \r\nb\n\n'), createHash('sha256').update('a\nb').digest('hex').slice(0, 8));
});

test('block: header, entries and footer survive a write then a read', () => {
  const entries = [
    { kind: 'question', target: 'app-05#Q3', fingerprint: 'a1b2c3d4', text: 'OK.' },
    { kind: 'test', target: 'app-05', fingerprint: '9a8b7c6d', text: 'partiel\nThe screen works, but\n--- the English text\n\n>>> overflows\n=== fin ===\n' },
    { kind: 'newIdea', target: null, fingerprint: null, text: 'A sound.' },
    { kind: 'remark', target: 'app-05', fingerprint: null, text: 'Longer than planned.' },
  ];
  const parsed = blockFormat.parseBlock(blockFormat.formatBlock({ date: '2026-12-14 08:12', ref: 'origin/main', commit: 'c07e5ca', entries }));
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.meta, { date: '2026-12-14 08:12', ref: 'origin/main', commit: 'c07e5ca' });
  assert.deepEqual(parsed.entries.map(({ kind, target, fingerprint: f, text }) => ({ kind, target, fingerprint: f, text })), entries);
});

test('block: malformed blocks are reported', () => {
  const ok = blockFormat.formatBlock({ date: '2026-12-14 08:12', ref: 'r', commit: 'c', entries: [{ kind: 'remark', target: 'app-05', text: 'x' }] });
  assert.equal(blockFormat.parseBlock(ok).errors.length, 0);
  assert.ok(blockFormat.parseBlock(ok.replace('=== fin ===', '')).errors.some((e) => /footer/.test(e.message)));
  assert.ok(blockFormat.parseBlock(ok.replace('=== Réponses', '=== Other')).errors.some((e) => /header/.test(e.message)));
  assert.ok(blockFormat.parseBlock(ok.replace('| x', 'x')).errors.some((e) => /unrecognised line/.test(e.message)));
  assert.ok(blockFormat.parseBlock(ok.replace('>>> remarque', '>>> bogus')).errors.some((e) => /malformed entry header/.test(e.message)));
});

test('the block format is the same function for any vocabulary object (shared with the browser)', () => {
  const again = createBlockFormat(vocab.answers);
  const entries = [{ kind: 'remark', target: 'x-01', fingerprint: null, text: 'a' }];
  const args = { date: '2026-12-14 08:12', ref: 'r', commit: 'c', entries };
  assert.equal(again.formatBlock(args), blockFormat.formatBlock(args));
});

test('answers check: a valid block passes, the fingerprint comes from the file', () => {
  withRepo((repo) => {
    const text = block([
      { kind: 'question', target: 'app-01#Q1', fingerprint: fp(repo, 'Q1'), text: 'OK for the recommendation.' },
      { kind: 'merge', target: 'app-01#Q2', fingerprint: fp(repo, 'Q2'), text: 'go' },
      { kind: 'test', target: 'app-01', fingerprint: fingerprint('Try it.'), text: 'ok' },
      { kind: 'idea', target: '5', fingerprint: fingerprint(repo.ideaFiles[0].ideas[0].sourceText), text: 'retenir\nbecause' },
      { kind: 'newIdea', target: null, text: 'New one.' },
      { kind: 'remark', target: 'app-01', text: 'Fine.' },
    ]);
    const { problems } = checkAnswers(text, { root: '.', repo });
    assert.deepEqual(problems.items, []);
  });
});

test('answers check: unknown ids, obsolete fingerprints and bad idea answers are errors', () => {
  withRepo((repo) => {
    const run = (entry) => checkAnswers(block([entry]), { root: '.', repo }).problems.items.map((p) => `${p.level} ${p.message}`);
    assert.ok(run({ kind: 'question', target: 'app-01#Q9', fingerprint: 'aaaaaaaa', text: 'x' }).some((l) => /ERROR unknown question/.test(l)));
    assert.ok(run({ kind: 'question', target: 'app-77#Q1', fingerprint: 'aaaaaaaa', text: 'x' }).some((l) => /unknown question/.test(l)));
    assert.ok(run({ kind: 'question', target: 'app-01#Q1', fingerprint: 'aaaaaaaa', text: 'x' }).some((l) => /obsolete fingerprint/.test(l)));
    assert.ok(run({ kind: 'test', target: 'app-01', fingerprint: 'aaaaaaaa', text: 'ok' }).some((l) => /obsolete fingerprint/.test(l)));
    assert.ok(run({ kind: 'idea', target: '99', fingerprint: 'aaaaaaaa', text: 'retenir' }).some((l) => /unknown idea/.test(l)));
    assert.ok(run({ kind: 'idea', target: '5', fingerprint: fingerprint(repo.ideaFiles[0].ideas[0].sourceText), text: 'maybe' }).some((l) => /must start with one of/.test(l)));
    assert.ok(run({ kind: 'remark', target: 'app-88', text: 'x' }).some((l) => /unknown lot/.test(l)));
    assert.ok(run({ kind: 'merge', target: 'app-01#Q1', fingerprint: fp(repo, 'Q1'), text: 'go' }).some((l) => /not a merge question/.test(l)));
  });
});

test('answers check: an already answered question is a warning, a malformed block an error', () => {
  withRepo((repo) => {
    const answered = checkAnswers(block([{ kind: 'question', target: 'app-01#Q3', fingerprint: fp(repo, 'Q3'), text: 'again' }]), { root: '.', repo });
    assert.equal(answered.problems.errorCount, 0);
    assert.equal(answered.problems.warnCount, 1);
    const broken = checkAnswers('not a block\n', { root: '.', repo });
    assert.ok(broken.problems.errorCount > 0);
  });
});

test('answers check: reads the fingerprints from a git ref', () => {
  const git = makeGitRepo({ [LOT_PATH]: LOT, 'assets/IDEAS.md': IDEAS });
  try {
    const repo = loadRepo(worktreeSource(git.root));
    const good = block([{ kind: 'question', target: 'app-01#Q1', fingerprint: fp(repo, 'Q1'), text: 'ok' }]);
    assert.equal(checkAnswers(good, { root: git.root, ref: 'origin/main' }).problems.errorCount, 0);
    const stale = good.replace(fp(repo, 'Q1'), 'deadbeef');
    assert.equal(checkAnswers(stale, { root: git.root, ref: 'origin/main' }).problems.errorCount, 1);
  } finally { git.cleanup(); }
});
