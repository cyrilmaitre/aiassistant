import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { test } from 'node:test';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { dependencySatisfied, planRepo } from '../../kit/tools/pm/planning.mjs';
import { renderIndex } from '../../kit/tools/pm/roadmap.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { vocab } from '../../kit/tools/pm/vocab.mjs';
import { lotText, tmpDir, writeFiles } from './helpers.mjs';

const OPEN_Q = '### Q1 — A\nType : question · Tâche : lot\nRecommandation : x\n';

/** Builds lots from specs: { n, type, status, depends, priority, tasks, questions }. */
function lotsFrom(specs) {
  const root = tmpDir();
  try {
    const files = {};
    for (const s of specs) {
      const num = String(s.n).padStart(2, '0');
      const header = {
        id: `app-${num}`, name: `lot-app-${num}-sample-lot`, status: s.status ?? 'planned', branches: '[]',
        depends_on: `[${(s.depends ?? []).join(', ')}]`, priority: s.priority === undefined ? undefined : String(s.priority),
      };
      files[`assets/lots/lot-app-${num}-sample-lot.md`] = lotText({ header, tasks: s.tasks, questions: s.questions, title: `# Lot app-${num} — Sample` });
    }
    if (specs.fix) files[`assets/fixes/${specs.fix.name}.md`] = specs.fix.text;
    writeFiles(root, files);
    return loadRepo(worktreeSource(root)).lots;
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const inMain = () => 'yes';
const ids = (list) => list.map((l) => l.header.id);

test('columns: 1 = can start now, k = 1 + the highest column of the dependencies', () => {
  const lots = lotsFrom([{ n: 1 }, { n: 2, depends: ['app-01'] }, { n: 3, depends: ['app-01', 'app-02'] }, { n: 4 }]);
  const plan = planRepo(lots, inMain);
  assert.deepEqual(plan.columns.map(ids), [['app-01', 'app-04'], ['app-02'], ['app-03']]);
});

test('columns: done lots are left out and satisfy their dependents; order is priority then number', () => {
  const lots = lotsFrom([{ n: 1, status: 'done' }, { n: 2, depends: ['app-01'], priority: 5 }, { n: 3, priority: 1 }, { n: 4 }, { n: 5, priority: 1 }]);
  const plan = planRepo(lots, inMain);
  assert.deepEqual(plan.columns.map(ids), [['app-03', 'app-05', 'app-02', 'app-04']]);
});

test('columns: a dependency cycle is refused', () => {
  const lots = lotsFrom([{ n: 1, depends: ['app-02'] }, { n: 2, depends: ['app-01'] }]);
  assert.throws(() => planRepo(lots, inMain), /dependency cycle: app-01 -> app-02 -> app-01/);
});

test('dependency satisfied: a lot when done, a task when [x] and in main, a fix when done', () => {
  const lots = lotsFrom([{ n: 1, status: 'done' }, { n: 2, tasks: '### [x] T1 — A\nFait : 2026-12-13\n### [ ] T2 — B\n' }, { n: 3 }]);
  const byId = new Map(lots.map((l) => [l.header.id, l]));
  const ok = (text, answer = 'yes') => dependencySatisfied(text, byId, () => answer);
  assert.equal(ok('app-01'), true);
  assert.equal(ok('app-03'), false);
  assert.equal(ok('app-02#T1'), true);
  assert.equal(ok('app-02#T1', '?'), true);
  assert.equal(ok('app-02#T1', 'no'), false);
  assert.equal(ok('app-02#T2'), false);
  assert.equal(ok('app-99'), false);
});

test('lists: ready, ready except N questions, blocked with reasons, in progress', () => {
  const lots = lotsFrom([
    { n: 1, status: 'ready' },
    { n: 2, questions: OPEN_Q + '\n' + OPEN_Q.replace('Q1', 'Q2') },
    { n: 3, depends: ['app-01'] },
    { n: 4, status: 'on_hold' },
    { n: 5, tasks: '### [!] T1 — A\nBloquée : waiting for art\n' },
    { n: 6, status: 'in_progress' },
    { n: 7, status: 'cancelled' },
    { n: 8, status: 'done' },
  ]);
  const plan = planRepo(lots, inMain);
  assert.deepEqual(ids(plan.ready), ['app-01']);
  assert.deepEqual(plan.readyExcept.map((r) => [r.lot.header.id, r.openQuestions]), [['app-02', 2]]);
  assert.deepEqual(plan.blocked.map((b) => [b.lot.header.id, b.reasons.map((r) => r.kind)]), [
    ['app-04', ['on_hold']], ['app-05', ['blocked_task']], ['app-03', ['dependency']],
  ]);
  assert.equal(plan.blocked[1].reasons[0].text, 'waiting for art');
  assert.deepEqual(ids(plan.inProgress), ['app-06']);
  assert.equal(plan.order.some((l) => ['app-07', 'app-08'].includes(l.header.id)), false);
});

test('lists: a task dependency that is not in main blocks the lot', () => {
  const lots = lotsFrom([{ n: 1, status: 'in_progress', tasks: '### [x] T1 — A\nFait : 2026-12-15\n' }, { n: 2, depends: ['app-01#T1'] }]);
  assert.deepEqual(ids(planRepo(lots, () => 'yes').ready), ['app-02']);
  assert.deepEqual(planRepo(lots, () => 'no').blocked.map((b) => b.lot.header.id), ['app-02']);
});

const FIX = (status) => `---\nid: fix-01\nname: fix-01-wrong-total\ntitle: Wrong total\nsummary: Wrong\ntype: fix\nstatus: ${status}\npo_test: none\nowner: claude\nbranches: [fix-01-wrong-total]\ndepends_on: []\nsoft_depends_on: []\nwaits: ""\nsources: []\ncreated: 2026-12-13\ndone: ""\n---\n# Correction fix-01 — Wrong total\n\n## Tâches\n### [ ] T1 — Fix\n\n## Questions au PO\nAucune.\n\n## Constat\nWrong.\n`;

function lotsAndFix(status) {
  const lots = lotsFrom([{ n: 1 }]);
  const root = tmpDir();
  try {
    writeFiles(root, { 'assets/fixes/fix-01-wrong-total.md': FIX(status), 'assets/lots/lot-app-01-sample-lot.md': lotText() });
    return loadRepo(worktreeSource(root)).lots;
  } finally { rmSync(root, { recursive: true, force: true }); }
  return lots;
}

test('index: header, one table per type in roadmap order, open fixes listed, done fixes never', () => {
  const lots = lotsFrom([{ n: 1, status: 'done' }, { n: 2, depends: ['app-01'] }, { n: 3, priority: 0 }]);
  const text = renderIndex(lots, inMain);
  assert.match(text, /^# Lots\n\nFichier généré par `node tools\/pm.mjs index`, ne pas modifier\./);
  assert.ok(text.includes(`| ${vocab.index.columns.join(' | ')} |`));
  const order = [...text.matchAll(/\[(app-\d+)\]/g)].map((m) => m[1]);
  assert.deepEqual(order, ['app-01', 'app-03', 'app-02']);
  assert.ok(renderIndex(lotsAndFix('ready'), inMain).includes('[fix-01](fixes/fix-01-wrong-total.md)'));
  assert.ok(!renderIndex(lotsAndFix('done'), inMain).includes('fix-01'));
});
