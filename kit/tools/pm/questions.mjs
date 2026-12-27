// Reader of the questions zone: `### Qn — title`, an info line, context, recommendation, answer.
import { splitBlocks } from './blocks.mjs';
import { looksLikeInfoLine, parseInfoLine } from './infoline.mjs';
import { joinTrimmed } from './text.mjs';
import { vocab } from './vocab.mjs';

const TITLE = /^### (Q\d+) — (\S.*?)\s*$/;
const RECOMMENDATION = new RegExp(`^${vocab.recommendationLabel} :`);

function indexesWhere(lines, mask, from, to, test) {
  const found = [];
  for (let i = from; i < to; i += 1) if (!mask[i] && test(lines[i])) found.push(i);
  return found;
}

/** Locates the answer; reports malformed or repeated answers. Returns { index, date, text } or null. */
function readAnswer(ctx, block, bodyStart) {
  const { lines, mask, file, problems } = ctx;
  const found = indexesWhere(lines, mask, bodyStart, block.end, (l) => l.startsWith(vocab.answerPrefix));
  if (found.length === 0) return null;
  if (found.length > 1) problems.error(file, found[1] + 1, 'a question has more than one answer');
  const index = found[0];
  const m = vocab.answerRegex.exec(lines[index]);
  if (!m) {
    problems.error(file, index + 1, `malformed answer line: ${lines[index]}`);
    return { index, date: null, text: '', line: index + 1 };
  }
  const text = joinTrimmed([m[2], ...lines.slice(index + 1, block.end)]);
  return { index, date: m[1], text, line: index + 1 };
}

function readRecommendation(ctx, block, bodyStart, limit) {
  const { lines, mask, file, problems } = ctx;
  const found = indexesWhere(lines, mask, bodyStart, block.end, (l) => RECOMMENDATION.test(l));
  const late = found.filter((i) => i >= limit);
  for (const i of late) problems.error(file, i + 1, 'a recommendation must come before the answer');
  const before = found.filter((i) => i < limit);
  if (before.length > 1) problems.error(file, before[1] + 1, 'a question has more than one recommendation');
  if (before.length === 0) return { index: -1, text: '' };
  return { index: before[0], text: joinTrimmed(lines.slice(before[0], limit)) };
}

function readQuestion(block, ctx) {
  const { lines, file, problems } = ctx;
  const m = TITLE.exec(lines[block.start]);
  if (!m) {
    problems.error(file, block.start + 1, `malformed question title (expected "### Q1 — Title"): ${lines[block.start]}`);
    return null;
  }
  let bodyStart = block.start + 1;
  let info = {};
  if (bodyStart < block.end && looksLikeInfoLine(lines[bodyStart])) {
    info = parseInfoLine(lines[bodyStart], vocab.questionInfoKeys, { file, line: bodyStart + 1 }, problems);
    bodyStart += 1;
  } else {
    problems.error(file, block.start + 1, `question ${m[1]} has no info line (Type, Task)`);
  }
  const answer = readAnswer(ctx, block, bodyStart);
  const limit = answer ? answer.index : block.end;
  const rec = readRecommendation(ctx, block, bodyStart, limit);
  const contextEnd = rec.index >= 0 ? rec.index : limit;
  return {
    id: m[1],
    title: m[2],
    line: block.start + 1,
    endLine: block.end,
    info,
    context: joinTrimmed(lines.slice(bodyStart, contextEnd)),
    recommendation: rec.text,
    answer: answer ? { date: answer.date, text: answer.text, line: answer.line } : null,
    sourceText: joinTrimmed(lines.slice(block.start, limit)),
  };
}

/** Reads all questions of the zone [from, to). */
export function readQuestions(ctx, from, to) {
  const { blocks } = splitBlocks(ctx.lines, ctx.mask, from, to);
  const questions = [];
  for (const block of blocks) {
    const q = readQuestion(block, ctx);
    if (!q) continue;
    if (questions.some((o) => o.id === q.id)) ctx.problems.error(ctx.file, q.line, `duplicate question id: ${q.id}`);
    questions.push(q);
  }
  return questions;
}
