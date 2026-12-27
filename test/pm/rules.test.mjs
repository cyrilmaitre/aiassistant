import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFiles, checkLot, errorsOf, LOT_PATH, lotText } from './helpers.mjs';

const SECOND = 'assets/lots/lot-app-02-second-lot.md';
const secondLot = (options = {}) => lotText({
  ...options,
  header: { id: 'app-02', name: 'lot-app-02-second-lot', branches: '[]', ...options.header },
  title: '# Lot app-02 — Second',
});

/** One passing and one failing case per rule: [rule, passing options, failing options, error regex]. */
const RULES = [
  ['valid baseline lot (no error at all)', {}, null, null],
  ['id must match the file name', {}, { header: { id: 'app-09' } }, /id app-09 does not match the file name/],
  ['name must match the file name', {}, { header: { name: 'lot-app-01-other' } }, /name lot-app-01-other does not match/],
  ['type allowed values', { header: { type: 'app' } }, { header: { type: 'zzz' } }, /invalid type: zzz/],
  ['status allowed values', { header: { status: 'ready' } }, { header: { status: 'review' } }, /invalid status: review/],
  ['po_test allowed values', { header: { po_test: 'ok' }, extra: '## Ce que le PO doit pouvoir essayer\nTry.\n' }, { header: { po_test: 'maybe' } }, /invalid po_test: maybe/],
  ['owner allowed values', { header: { owner: 'vibe' } }, { header: { owner: 'bob' } }, /invalid owner: bob/],
  ['created is an ISO date', { header: { created: '2026-02-28' } }, { header: { created: '2026-02-30' } }, /created is not an ISO date/],
  ['done is an ISO date or empty', { header: { done: '2026-12-13' } }, { header: { done: '13/12/2026' } }, /done is not an ISO date/],
  ['priority is an integer', { header: { priority: '3' } }, { header: { priority: 'high' } }, /priority must be an integer/],
  ['list keys are lists', {}, { header: { branches: 'single' } }, /branches must be a list/],
  ['file name pattern', {}, null, null],
  ['tasks is the first section', {}, { sections: '## But\nGoal.\n\n## Tâches\n### [ ] T1 — A\n\n## Questions au PO\nNone.\n' }, /tasks section must be the first section|out of order/],
  ['section order', {}, { sections: '## Tâches\n### [ ] T1 — A\n\n## But\nGoal.\n\n## Questions au PO\nNone.\n' }, /section out of order: Questions au PO/],
  ['unknown section', { extra: '## Existant\nx\n' }, { extra: '## Bonus\nx\n' }, /unknown section: Bonus/],
  ['duplicate section', {}, { extra: '## But\nAgain.\n' }, /duplicate section: But/],
  ['required sections', {}, { sections: '## Tâches\n### [ ] T1 — A\n\n## Questions au PO\nNone.\n' }, /missing required section: But/],
  ['po_test not none needs the PO try section', { header: { po_test: 'todo' }, extra: '## Ce que le PO doit pouvoir essayer\nTry.\n' }, { header: { po_test: 'todo' } }, /po_test is todo: the section/],
  ['title line', {}, { title: '# Lot wrong — Sample' }, /title must read "# Lot app-01 — <title>"/],
  ['title line uses the first alias', { header: { aliases: '[5 bis]' }, title: '# Lot 5 bis — Sample' }, { header: { aliases: '[5 bis]' } }, /title must read "# Lot 5 bis — /],
  ['table of 10 rows is allowed', { extra: `## Existant\n| a | b |\n|---|---|\n${'| 1 | 2 |\n'.repeat(10)}` }, { extra: `## Existant\n| a | b |\n|---|---|\n${'| 1 | 2 |\n'.repeat(11)}` }, /table with 11 rows/],
  ['task title syntax', {}, { tasks: '### [ ] 1 — A\n### [ ] F1 — Final\n' }, /malformed task title/],
  ['task ids are unique', {}, { tasks: '### [ ] T1 — A\n### [ ] T1 — B\n' }, /duplicate task id: T1/],
  ['end tasks go last', {}, { tasks: '### [ ] F1 — Final\n### [ ] T1 — A\n' }, /task T1 comes after the end task F1/],
  ['[x] needs Fait', { tasks: '### [x] T1 — A\nFait : 2026-12-13\n' }, { tasks: '### [x] T1 — A\ndescription only\n' }, /needs the info key "Fait"/],
  ['Fait is an ISO date', {}, { tasks: '### [x] T1 — A\nFait : yesterday\n' }, /Fait is not an ISO date/],
  ['[-] needs Annulée', { tasks: '### [-] T1 — A\nAnnulée : 2026-12-13, why\n' }, { tasks: '### [-] T1 — A\n' }, /needs the info key "Annulée"/],
  ['[!] needs Bloquée', { tasks: '### [!] T1 — A\nBloquée : waiting\n' }, { tasks: '### [!] T1 — A\n' }, /needs the info key "Bloquée"/],
  ['[>] needs an existing target', { tasks: '### [>] T1 — A\nDéplacée : app-02#T1\n', second: true }, { tasks: '### [>] T1 — A\nDéplacée : app-02#T9\n', second: true }, /unknown task: app-02#T9/],
  ['[>] target must be a task', {}, { tasks: '### [>] T1 — A\nDéplacée : app-02\n', second: true }, /moved target must be an existing task/],
  ['Attend points to an existing task', { tasks: '### [ ] T1 — A\nAttend : app-02#T1\n', second: true }, { tasks: '### [ ] T1 — A\nAttend : app-77#T1\n', second: true }, /unknown lot: app-77#T1/],
  ['unknown task info key', {}, { tasks: '### [ ] T1 — A\nFoo : bar\n' }, /unknown info key: Foo/],
  ['question title syntax', { questions: '### Q1 — A\nType : question · Tâche : lot\nRecommandation : x\n' }, { questions: '### Question — A\n' }, /malformed question title/],
  ['question Tâche points to a task or lot', { questions: '### Q1 — A\nType : question · Tâche : T1\nRecommandation : x\n' }, { questions: '### Q1 — A\nType : question · Tâche : T9\nRecommandation : x\n' }, /unknown task: T9/],
  ['question Type values', {}, { questions: '### Q1 — A\nType : poll · Tâche : lot\nRecommandation : x\n' }, /invalid question type: poll/],
  ['question needs Type and Tâche', {}, { questions: '### Q1 — A\nTâche : lot\nRecommandation : x\n' }, /needs the info key "Type"/],
  ['Suite de points to a question', { questions: '### Q1 — A\nType : question · Tâche : lot\nRecommandation : x\nRéponse (PO 2026-12-13) : ok\n### Q2 — B\nType : question · Tâche : lot · Suite de : Q1\nRecommandation : y\n' }, { questions: '### Q2 — B\nType : question · Tâche : lot · Suite de : Q1\nRecommandation : y\n' }, /follows an unknown question: Q1/],
  ['answer date is a real date', {}, { questions: '### Q1 — A\nType : question · Tâche : lot\nRecommandation : x\nRéponse (PO 2026-02-30) : ok\n' }, /answer date is not a valid date/],
  ['dependencies exist', { header: { depends_on: '[app-02]' }, second: true }, { header: { depends_on: '[app-55]' } }, /depends_on: reference to an unknown lot: app-55/],
  ['dependencies to a task exist', { header: { depends_on: '[app-02#T1]' }, second: true }, { header: { depends_on: '[app-02#T8]' }, second: true }, /unknown task: app-02#T8/],
  ['dependency syntax', {}, { header: { soft_depends_on: '[App_5]' } }, /malformed reference: App_5/],
];

for (const [name, pass, fail, expected] of RULES) {
  test(`rule: ${name}`, () => {
    const files = (options) => ({ [LOT_PATH]: lotText(options), ...(options.second ? { [SECOND]: secondLot() } : {}) });
    const passing = errorsOf(checkFiles(files(pass)));
    assert.deepEqual(passing, [], 'the passing case must have no error');
    if (!fail) return;
    const failing = errorsOf(checkFiles(files(fail)));
    assert.ok(failing.some((l) => expected.test(l)), `expected ${expected}, got:\n${failing.join('\n')}`);
  });
}

test('rule: open question without recommendation is a warning, not an error', () => {
  const lines = checkLot({ questions: '### Q1 — A\nType : question · Tâche : lot\nContext only.\n' });
  assert.deepEqual(errorsOf(lines), []);
  assert.ok(lines.some((l) => /^WARN .*open question Q1 has no recommendation/.test(l)));
  const answered = checkLot({ questions: '### Q1 — A\nType : question · Tâche : lot\nRéponse (PO 2026-12-13) : ok\n' });
  assert.ok(!answered.some((l) => /no recommendation/.test(l)));
});

test('rule: ids are unique across lots', () => {
  const copy = lotText({ header: { name: 'lot-app-02-second-lot' } });
  assert.ok(errorsOf(checkFiles({ [LOT_PATH]: lotText(), [SECOND]: copy })).some((l) => /duplicate id app-01/.test(l)));
  assert.deepEqual(errorsOf(checkFiles({ [LOT_PATH]: lotText(), [SECOND]: secondLot() })), []);
});

test('rule: dependency cycle is refused, a chain is accepted', () => {
  const a = lotText({ header: { depends_on: '[app-02]' } });
  const chain = errorsOf(checkFiles({ [LOT_PATH]: a, [SECOND]: secondLot() }));
  assert.deepEqual(chain, []);
  const cycle = errorsOf(checkFiles({ [LOT_PATH]: a, [SECOND]: secondLot({ header: { soft_depends_on: '[app-01]' } }) }));
  assert.ok(cycle.some((l) => /dependency cycle: app-01 -> app-02 -> app-01/.test(l)));
});

test('rule: a file not in the format is a warning and is not read', () => {
  const lines = checkFiles({ 'assets/lots/lot-05.md': 'whatever\n', 'assets/IDEAS.md': '| # | x |\n|---|---|\n| 1 | y |\n' });
  assert.deepEqual(errorsOf(lines), []);
  assert.equal(lines.filter((l) => /not in the format/.test(l)).length, 2);
});

test('rule: the lot file name is checked', () => {
  const bad = checkFiles({ 'assets/lots/lot-app-1-x.md': lotText() });
  assert.ok(errorsOf(bad).some((l) => /file name must be lot-<type>-<index>/.test(l)));
  const oneWord = checkFiles({ 'assets/lots/lot-app-01-single.md': lotText({ header: { name: 'lot-app-01-single' } }) });
  assert.ok(errorsOf(oneWord).some((l) => /file name must be/.test(l)));
});

const IDEAS = 'assets/IDEAS.md';
const idea = (n, status = 'à étudier') => `### ${n} — Idea ${n}\nDate : 2026-12-13 · Statut : ${status}\nText.\n`;

test('rule: idea numbers are unique, even across files', () => {
  assert.deepEqual(errorsOf(checkFiles({ [IDEAS]: idea(1) + idea(2), 'assets/IDEAS-TREATED.md': idea(3) })), []);
  const dup = checkFiles({ [IDEAS]: idea(1) + idea(2), 'assets/IDEAS-TREATED.md': idea(2) });
  assert.ok(errorsOf(dup).some((l) => /idea number 2 is also used/.test(l)));
  assert.ok(errorsOf(checkFiles({ [IDEAS]: idea(1) + idea(1) })).some((l) => /duplicate idea number: 1/.test(l)));
});

test('rule: idea status is valid and "retenue" points to an existing lot', () => {
  const ok = checkFiles({ [IDEAS]: idea(1, 'retenue → app-01'), [LOT_PATH]: lotText() });
  assert.deepEqual(errorsOf(ok), []);
  const unknown = checkFiles({ [IDEAS]: idea(1, 'retenue → app-99'), [LOT_PATH]: lotText() });
  assert.ok(errorsOf(unknown).some((l) => /retained by an unknown lot: app-99/.test(l)));
  assert.ok(errorsOf(checkFiles({ [IDEAS]: idea(1, 'peut-être') })).some((l) => /invalid idea status/.test(l)));
});
