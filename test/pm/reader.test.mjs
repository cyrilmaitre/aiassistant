import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readIdeaFile } from '../../kit/tools/pm/ideas.mjs';
import { readLot } from '../../kit/tools/pm/lot.mjs';
import { Problems } from '../../kit/tools/pm/problems.mjs';
import { lotText } from './helpers.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function read(text) {
  const problems = new Problems();
  const lot = readLot('x.md', text, problems);
  return { lot, problems, messages: problems.items.map((p) => `${p.level} ${p.line} ${p.message}`) };
}

test('front matter: strings, quoted text, lists and empty values', () => {
  const { lot, problems } = read(fixture('valid-lot.md'));
  assert.equal(problems.errorCount, 0);
  assert.equal(lot.header.id, 'app-07');
  assert.equal(lot.header.title, 'Fixture lot');
  assert.deepEqual(lot.header.branches, ['lot-app-07-fixture-lot', 'other-branch']);
  assert.deepEqual(lot.header.sources, ['idée 33', 'PO 2026-12-13']);
  assert.deepEqual(lot.header.soft_depends_on, []);
  assert.equal(lot.header.waits, '');
  assert.equal(lot.headerLines.status, 7);
});

test('front matter: unknown key, duplicate key, malformed value, blank line and comment are errors', () => {
  const bad = lotText({ header: { colour: 'red', status: 'ready' } }).replace('---\n# Lot', 'status: done\n\n# comment\n---\n# Lot');
  const { messages } = read(bad);
  assert.ok(messages.some((m) => /unknown front matter key: colour/.test(m)));
  assert.ok(messages.some((m) => /duplicate front matter key: status/.test(m)));
  assert.ok(messages.some((m) => /blank line in front matter/.test(m)));
  assert.ok(messages.some((m) => /unrecognised front matter line: # comment|comment in front matter/.test(m)));
  assert.ok(read(lotText({ header: { branches: '[a, ' } })).messages.some((m) => /malformed value for branches/.test(m)));
});

test('front matter: missing block and missing keys are errors', () => {
  assert.ok(read('# Lot x — y\n').messages.some((m) => /must start with a front matter/.test(m)));
  assert.ok(read(lotText({ header: { owner: undefined } })).messages.some((m) => /missing front matter key: owner/.test(m)));
});

test('tasks: states, info lines, descriptions and line numbers', () => {
  const { lot } = read(fixture('valid-lot.md'));
  assert.deepEqual(lot.tasks.map((t) => [t.id, t.state]), [['T1', 'x'], ['T2', '-'], ['T3', '>'], ['T4', '!'], ['T5', '~'], ['F1', ' ']]);
  const t1 = lot.tasks[0];
  assert.equal(t1.info.done, '2026-12-14');
  assert.equal(t1.info.commits, 'a1b2c3d, e4f5a6b');
  assert.equal(t1.description, 'Free description\non two lines.');
  assert.equal(t1.title, 'Done task');
  assert.equal(lot.tasks[4].info.poTest, 'oui');
  assert.ok(t1.line > 0 && t1.endLine >= t1.line);
});

test('tasks: unknown info key, malformed title and duplicate id are errors', () => {
  const tasks = '### [ ] T1 — A\nColour : red\n### [ ] T2 - wrong dash\n### [ ] T1 — Again\n';
  const { messages } = read(lotText({ tasks }));
  assert.ok(messages.some((m) => /unknown info key: Colour/.test(m)));
  assert.ok(messages.some((m) => /malformed task title/.test(m)));
  assert.ok(messages.some((m) => /duplicate task id: T1/.test(m)));
});

test('questions: info, context, recommendation, answer and exact source text', () => {
  const { lot } = read(fixture('valid-lot.md'));
  const [q1, q2] = lot.questions;
  assert.equal(q1.answer, null);
  assert.equal(q1.info.task, 'T4');
  assert.equal(q1.recommendation, 'Recommandation : do it, because.');
  assert.equal(q1.context, 'Some context.');
  assert.equal(q2.answer.date, '2026-12-14');
  assert.equal(q2.answer.text, 'go\nsecond answer line');
  assert.equal(q2.info.follows, 'Q1');
  assert.equal(q2.sourceText, '### Q2 — Answered question\nType : fusion · Tâche : lot · Branche : other-branch · Suite de : Q1\nContext line.\nRecommandation : go.');
  assert.ok(q1.sourceText.startsWith('### Q1 — Open question') && q1.sourceText.endsWith('because.'));
});

test('questions: malformed title, missing info line, bad answer and repeated answer are errors', () => {
  const questions = '### Q1 — A\nno info here\n### Question 2\n### Q3 — C\nType : question · Tâche : lot\nRéponse (PO bad) : x\n### Q4 — D\nType : question · Tâche : lot\nRéponse (PO 2026-12-14) : a\nRéponse (PO 2026-12-14) : b\n';
  const { messages } = read(lotText({ questions }));
  assert.ok(messages.some((m) => /question Q1 has no info line/.test(m)));
  assert.ok(messages.some((m) => /malformed question title/.test(m)));
  assert.ok(messages.some((m) => /malformed answer line/.test(m)));
  assert.ok(messages.some((m) => /more than one answer/.test(m)));
});

test('lot body: unexpected line before the first section is an error', () => {
  const { messages } = read(lotText({ title: '# Lot app-01 — Sample\nstray text' }));
  assert.ok(messages.some((m) => /unexpected line before the first section: stray text/.test(m)));
});

test('headings inside code fences are not read as tasks', () => {
  const tasks = '### [ ] T1 — A\n```\n### [ ] T9 — not a task\n```\n';
  assert.deepEqual(read(lotText({ tasks })).lot.tasks.map((t) => t.id), ['T1']);
});

test('ideas: fields, statuses, text, note and source span', () => {
  const problems = new Problems();
  const file = readIdeaFile('IDEAS.md', fixture('valid-ideas.md'), problems);
  assert.equal(problems.errorCount, 0);
  assert.deepEqual(file.ideas.map((i) => i.number), [1, 2, 3]);
  assert.equal(file.ideas[0].text, 'Text of the idea\non two lines.');
  assert.equal(file.ideas[0].note, 'Note : see elsewhere.');
  assert.deepEqual(file.ideas[1].status, { kind: 'retained', target: 'app-01' });
  assert.equal(file.ideas[2].status.kind, 'proposed');
  assert.ok(file.ideas[0].sourceText.startsWith('### 1 — First idea') && file.ideas[0].sourceText.endsWith('see elsewhere.'));
});

test('ideas: old table files are detected, bad lines are errors', () => {
  const old = readIdeaFile('IDEAS.md', '| # | Date |\n|---|---|\n| 1 | x |\n', new Problems());
  assert.equal(old.format, 'old');
  const problems = new Problems();
  const text = '### 1 — A\nno info\n### x — B\n### 2 — C\nDate : 2026-13-45 · Statut : nope\n### 2 — D\nDate : 2026-12-13 · Statut : écartée\n## Stray\n';
  readIdeaFile('IDEAS.md', text, problems);
  const all = problems.items.map((p) => p.message).join('\n');
  for (const re of [/no info line/, /malformed idea title/, /not an ISO date/, /invalid idea status/, /duplicate idea number/, /unexpected heading/]) assert.match(all, re);
});

test('front matter: plain text with spaces is accepted, an unclosed quote or bracket is an error', () => {
  const plain = read(lotText({ header: { title: 'Plain text with spaces, and commas', summary: 'Text: with colon' } }));
  assert.equal(plain.problems.errorCount, 0);
  assert.equal(plain.lot.header.title, 'Plain text with spaces, and commas');
  assert.ok(read(lotText({ header: { title: '"unclosed' } })).messages.some((m) => /malformed value for title/.test(m)));
  assert.ok(read(lotText({ header: { aliases: '[unclosed' } })).messages.some((m) => /malformed value for aliases/.test(m)));
});
