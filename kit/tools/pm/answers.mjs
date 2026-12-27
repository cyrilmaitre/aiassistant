// `pm answers check`: verifies a block of PO answers against the files of a ref.
import { fingerprint, createBlockFormat } from './answers-format.mjs';
import { loadRepo } from './load.mjs';
import { allItems, isClosed } from './registers.mjs';
import { Problems } from './problems.mjs';
import { gitSource } from './source.mjs';
import { isMergeQuestion, isOpen } from './rules/questions.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';
import { vocab } from './vocab.mjs';

export const blockFormat = createBlockFormat(vocab.answers);

/** Text each fingerprint is computed from. */
export function sourceTexts(repo) {
  const questions = new Map();
  const tests = new Map();
  const ideas = new Map();
  for (const lot of repo.lots) {
    for (const q of lot.questions) questions.set(`${lot.header.id}#${q.id}`, { lot, question: q });
    const section = lot.sections.find((s) => s.key === 'poTry');
    if (section) tests.set(lot.header.id, { lot, text: section.text });
  }
  for (const file of repo.ideaFiles) for (const idea of file.ideas) ideas.set(String(idea.number), { idea, file });
  const items = new Map(allItems(repo.registers).map((i) => [i.id, i]));
  return { questions, tests, ideas, items };
}

function fail(problems, entry, message) {
  problems.error('block', entry.line, message);
}

function checkQuestion(entry, texts, problems) {
  const found = texts.questions.get(entry.target ?? '');
  if (!found) return fail(problems, entry, `unknown question: ${entry.target}`);
  const q = found.question;
  if (entry.fingerprint !== fingerprint(q.sourceText)) fail(problems, entry, `obsolete fingerprint for ${entry.target}: the question changed since the copy`);
  if (entry.kind === 'merge' && !isMergeQuestion(q)) fail(problems, entry, `${entry.target} is not a merge question`);
  if (!isOpen(q)) problems.warn('block', entry.line, `${entry.target} is already answered`);
  return undefined;
}

function checkTest(entry, texts, problems) {
  const found = texts.tests.get(entry.target ?? '');
  if (!found) return fail(problems, entry, `unknown test target (no section to try): ${entry.target}`);
  if (entry.fingerprint !== fingerprint(found.text)) fail(problems, entry, `obsolete fingerprint for the test of ${entry.target}`);
  if (found.lot.header.po_test !== 'todo') problems.warn('block', entry.line, `the test of ${entry.target} is not waiting (po_test: ${found.lot.header.po_test})`);
  return undefined;
}

function checkIdea(entry, texts, problems) {
  const found = texts.ideas.get(entry.target ?? '');
  if (!found) return fail(problems, entry, `unknown idea: ${entry.target}`);
  if (entry.fingerprint !== fingerprint(found.idea.sourceText)) fail(problems, entry, `obsolete fingerprint for idea ${entry.target}`);
  const first = entry.text.trim().split('\n')[0];
  if (!vocab.answers.ideaActions.some((a) => first === a || first.startsWith(`${a} `) || first.startsWith(`${a}:`))) {
    fail(problems, entry, `an idea answer must start with one of: ${vocab.answers.ideaActions.join(', ')}`);
  }
  return undefined;
}

function checkItem(entry, texts, problems) {
  const item = texts.items.get(entry.target ?? '');
  if (!item || item.kind !== entry.kind) return fail(problems, entry, `unknown ${entry.kind}: ${entry.target}`);
  if (entry.fingerprint !== fingerprint(item.sourceText)) fail(problems, entry, `obsolete fingerprint for ${entry.target}: it changed since the copy`);
  if (entry.text.trim() === '') fail(problems, entry, `the answer on ${entry.target} is empty`);
  if (isClosed(item)) problems.warn('block', entry.line, `${entry.target} is already closed`);
  return undefined;
}

const CHECKERS = { question: checkQuestion, merge: checkQuestion, test: checkTest, idea: checkIdea, project: checkItem, action: checkItem, risk: checkItem, request: checkItem };

function lotIds(repo) {
  return new Set(repo.lots.map((l) => l.header.id));
}

/** Checks the block text. Returns { problems, entries }. `repo` is injectable; default reads `ref`. */
export function checkAnswers(blockText, { root, ref = MAIN_REF, repo = null }) {
  const problems = new Problems();
  const parsed = blockFormat.parseBlock(blockText);
  for (const e of parsed.errors) problems.error('block', e.line, e.message);
  if (parsed.errors.length > 0) return { problems, entries: parsed.entries };
  const data = repo ?? loadRepo(gitSource(root, ref));
  const texts = sourceTexts(data);
  const ids = lotIds(data);
  for (const entry of parsed.entries) {
    if (CHECKERS[entry.kind] && !entry.fingerprint) fail(problems, entry, 'a fingerprint is required');
    else if (entry.kind === 'remark' && !ids.has(entry.target ?? '')) fail(problems, entry, `unknown lot: ${entry.target}`);
    else if (CHECKERS[entry.kind]) CHECKERS[entry.kind](entry, texts, problems);
  }
  return { problems, entries: parsed.entries };
}
