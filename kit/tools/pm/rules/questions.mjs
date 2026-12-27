// Rules on questions: required info, targets, recommendation, answer date.
import { infoLabel, isIsoDate, vocab } from '../vocab.mjs';

export function isOpen(question) {
  return question.answer === null;
}

/** A question that asks for a go before a merge (no options, no recommendation needed). */
export const isMergeQuestion = (question) => question.info.type === vocab.questionTypes[1];

function checkInfo(lot, q, problems) {
  const { type, task, follows, branch } = q.info;
  const at = q.line + 1;
  if (type === undefined) problems.error(lot.path, at, `question ${q.id} needs the info key "Type"`);
  else if (!vocab.questionTypes.includes(type)) problems.error(lot.path, at, `invalid question type: ${type} (allowed: ${vocab.questionTypes.join(', ')})`);
  if (task === undefined) {
    problems.error(lot.path, at, `question ${q.id} needs the info key "${infoLabel(vocab.questionInfoKeys, 'task')}" (a task id or "${vocab.lotTaskTarget}")`);
  } else if (task !== vocab.lotTaskTarget && !lot.tasks.some((t) => t.id === task)) {
    problems.error(lot.path, at, `question ${q.id} points to an unknown task: ${task}`);
  }
  if (follows !== undefined && !lot.questions.some((o) => o.id === follows)) {
    problems.error(lot.path, at, `question ${q.id} follows an unknown question: ${follows}`);
  }
  if (isMergeQuestion(q) && branch === undefined) problems.warn(lot.path, at, `merge question ${q.id} has no branch`);
}

function checkOpenAndAnswer(lot, q, problems) {
  if (isOpen(q) && !isMergeQuestion(q) && q.recommendation === '') problems.warn(lot.path, q.line, `open question ${q.id} has no recommendation`);
  if (q.answer && q.answer.date && !isIsoDate(q.answer.date)) {
    problems.error(lot.path, q.answer.line, `answer date is not a valid date: ${q.answer.date}`);
  }
  if (q.answer && q.answer.date && q.answer.text === '') problems.error(lot.path, q.answer.line, `answer of ${q.id} is empty`);
}

/** Rules on the questions of one lot. */
export function checkQuestions(lot, problems) {
  for (const q of lot.questions) {
    checkInfo(lot, q, problems);
    checkOpenAndAnswer(lot, q, problems);
  }
}
