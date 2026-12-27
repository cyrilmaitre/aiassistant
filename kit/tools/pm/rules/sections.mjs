// Rules on the section layout, the title line and the tables of a lot.
import { vocab } from '../vocab.mjs';
import { fenceMask } from '../text.mjs';

const MAX_TABLE_ROWS = 10;

function checkSectionOrder(lot, problems) {
  const order = vocab.sections.map((s) => s.key);
  let last = -1;
  const seen = new Set();
  for (const s of lot.sections) {
    if (s.key === null) {
      problems.error(lot.path, s.line, `unknown section: ${s.title}`);
      continue;
    }
    if (seen.has(s.key)) problems.error(lot.path, s.line, `duplicate section: ${s.title}`);
    seen.add(s.key);
    const rank = order.indexOf(s.key);
    if (rank < last) problems.error(lot.path, s.line, `section out of order: ${s.title}`);
    last = Math.max(last, rank);
  }
}

function checkRequired(lot, problems) {
  const keys = lot.sections.map((s) => s.key);
  const first = lot.sections[0];
  if (first && first.key !== 'tasks' && keys.includes('tasks')) {
    problems.error(lot.path, first.line, `the tasks section must be the first section, found: ${first.title}`);
  }
  const title = (key) => vocab.sections.find((s) => s.key === key).title;
  for (const key of vocab.requiredSections[lot.kind]) {
    if (!keys.includes(key)) problems.error(lot.path, 1, `missing required section: ${title(key)}`);
  }
  const poTest = lot.header.po_test;
  if (lot.kind === 'lot' && typeof poTest === 'string' && poTest !== 'none' && !keys.includes('poTry')) {
    problems.error(lot.path, lot.headerLines.po_test, `po_test is ${poTest}: the section "${title('poTry')}" is required`);
  }
}

function checkTitleLine(lot, problems) {
  if (!lot.title) return;
  const aliased = Array.isArray(lot.header.aliases) && lot.header.aliases.length > 0 && lot.kind === 'lot';
  const label = aliased ? lot.header.aliases[0] : lot.header.id;
  const word = lot.kind === 'fix' ? vocab.fixTitlePrefix : vocab.lotTitlePrefix;
  const prefix = `${word} ${label} — `;
  if (!lot.title.text.startsWith(prefix) || lot.title.text.length === prefix.length) {
    problems.error(lot.path, lot.title.line, `title must read "# ${prefix}<title>"`);
  }
}

function tableGroups(lines) {
  const mask = fenceMask(lines);
  const groups = [];
  let current = null;
  lines.forEach((line, i) => {
    const isRow = !mask[i] && line.trimStart().startsWith('|');
    if (isRow && current === null) current = { start: i + 1, rows: [] };
    if (isRow) current.rows.push(line);
    if (!isRow && current !== null) { groups.push(current); current = null; }
  });
  if (current !== null) groups.push(current);
  return groups;
}

function checkTables(lot, problems) {
  for (const group of tableGroups(lot.lines)) {
    const separator = group.rows.length > 1 && /^\s*\|[\s:|-]+\|?\s*$/.test(group.rows[1]) ? 1 : 0;
    const dataRows = group.rows.length - 1 - separator;
    if (dataRows > MAX_TABLE_ROWS) {
      problems.error(lot.path, group.start, `table with ${dataRows} rows (at most ${MAX_TABLE_ROWS}; move it to an annex file)`);
    }
  }
}

/** Rules on sections, title line and tables. */
export function checkSections(lot, problems) {
  checkSectionOrder(lot, problems);
  checkRequired(lot, problems);
  checkTitleLine(lot, problems);
  checkTables(lot, problems);
}
