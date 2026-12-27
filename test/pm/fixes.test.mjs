import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFiles, errorsOf, LOT_PATH, lotText } from './helpers.mjs';

const FIX_PATH = 'assets/fixes/fix-07-wrong-total.md';

function fixText({ header = {}, sections, title = '# Correction fix-07 — Wrong total' } = {}) {
  const base = {
    id: 'fix-07', name: 'fix-07-wrong-total', title: '"Wrong total"', summary: '"The total is wrong"', type: 'fix', status: 'ready',
    po_test: 'none', owner: 'claude', branches: '[fix-07-wrong-total]', depends_on: '[]', soft_depends_on: '[]',
    waits: '""', sources: '[PO 2026-12-13]', created: '2026-12-13', done: '""',
  };
  const head = Object.entries({ ...base, ...header }).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n');
  const body = sections ?? '## Tâches\n### [ ] T1 — Fix\n### [ ] F1 — Test\n\n## Questions au PO\nAucune.\n\n## Constat\nWrong.\n\n## Journal\n- 2026-12-13 : created\n';
  return `---\n${head}\n---\n${title}\n\n${body}`;
}

const checkFix = (options, extra = {}) => checkFiles({ [FIX_PATH]: fixText(options), ...extra });

test('fix: a valid fix passes, adr and aliases are optional', () => {
  assert.deepEqual(errorsOf(checkFix()), []);
  assert.deepEqual(errorsOf(checkFix({ header: { adr: '[ADR-012]', aliases: '[]' } })), []);
});

test('fix: the assets/fixes folder may be absent', () => {
  assert.deepEqual(errorsOf(checkFiles({ [LOT_PATH]: lotText() })), []);
});

test('fix: the Constat section is mandatory', () => {
  const sections = '## Tâches\n### [ ] T1 — Fix\n\n## Questions au PO\nAucune.\n';
  assert.ok(errorsOf(checkFix({ sections })).some((l) => /missing required section: Constat/.test(l)));
});

test('fix: lot-only sections are unknown, Constat is unknown in a lot', () => {
  const sections = '## Tâches\n### [ ] T1 — Fix\n\n## Questions au PO\nAucune.\n\n## Constat\nx\n\n## But\nx\n';
  assert.ok(errorsOf(checkFix({ sections })).some((l) => /unknown section: But/.test(l)));
  assert.ok(errorsOf(checkFiles({ [LOT_PATH]: lotText({ extra: '## Constat\nx\n' }) })).some((l) => /unknown section: Constat/.test(l)));
});

test('fix: type, file name and title line are checked', () => {
  assert.ok(errorsOf(checkFix({ header: { type: 'app' } })).some((l) => /type app does not match the file name/.test(l)));
  assert.ok(errorsOf(checkFix({ header: { id: 'fix-08' } })).some((l) => /id fix-08 does not match/.test(l)));
  assert.ok(errorsOf(checkFix({ title: '# Lot fix-07 — Wrong total' })).some((l) => /title must read "# Correction fix-07 — /.test(l)));
  assert.ok(errorsOf(checkFiles({ 'assets/fixes/fix-7-x.md': fixText() })).some((l) => /file name must be fix-<index>/.test(l)));
});

test('fix: a lot may depend on a fix, an unknown fix is an error', () => {
  const lot = (dep) => ({ [LOT_PATH]: lotText({ header: { depends_on: `[${dep}]` } }), [FIX_PATH]: fixText() });
  assert.deepEqual(errorsOf(checkFiles(lot('fix-07'))), []);
  assert.ok(errorsOf(checkFiles(lot('fix-09'))).some((l) => /unknown lot: fix-09/.test(l)));
});

test('fix: ids and the end task rule apply as for lots', () => {
  const sections = '## Tâches\n### [ ] F1 — Test\n### [ ] T1 — Fix\n\n## Questions au PO\nAucune.\n\n## Constat\nx\n';
  assert.ok(errorsOf(checkFix({ sections })).some((l) => /comes after the end task F1/.test(l)));
});
