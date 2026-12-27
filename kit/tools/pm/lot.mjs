// Reader of a lot file: front matter, title, sections, tasks, questions.
import { readFrontMatter } from './frontmatter.mjs';
import { readQuestions } from './questions.mjs';
import { readTasks } from './tasks.mjs';
import { fenceMask, isBlank, joinTrimmed, splitLines } from './text.mjs';
import { vocab } from './vocab.mjs';

const SECTION = /^##(?!#)[ \t]*(.*?)\s*$/;
const TITLE = /^# (\S.*)$/;

function sectionKey(title, kind) {
  return vocab.sections.find((s) => s.title === title && s.kinds.includes(kind))?.key ?? null;
}

/** Finds the `##` sections after index `from`; each has its body line range [bodyFrom, bodyTo). */
function findSections(lines, mask, from, kind) {
  const heads = [];
  for (let i = from; i < lines.length; i += 1) {
    const m = !mask[i] && SECTION.exec(lines[i]);
    if (m) heads.push({ index: i, title: m[1] });
  }
  return heads.map((h, i) => ({
    title: h.title,
    key: sectionKey(h.title, kind),
    line: h.index + 1,
    bodyFrom: h.index + 1,
    bodyTo: i + 1 < heads.length ? heads[i + 1].index : lines.length,
  }));
}

/** Reads the `# Lot <label> — <title>` line; reports anything else before the first section. */
function readTitle(lines, from, firstSection, ctx) {
  let title = null;
  for (let i = from; i < firstSection; i += 1) {
    if (isBlank(lines[i])) continue;
    const m = TITLE.exec(lines[i]);
    if (m && title === null) title = { text: m[1], line: i + 1 };
    else ctx.problems.error(ctx.file, i + 1, `unexpected line before the first section: ${lines[i]}`);
  }
  if (title === null) ctx.problems.error(ctx.file, from + 1, 'missing lot title line (# Lot <label> — <title>)');
  return title;
}

function sectionByKey(sections, key) {
  return sections.find((s) => s.key === key) ?? null;
}

/** Reads a lot file. Never throws on bad content: problems go to `problems`. */
export function readLot(path, text, problems, kind = 'lot') {
  const lines = splitLines(text);
  const mask = fenceMask(lines);
  const ctx = { file: path, lines, mask, problems };
  const fm = readFrontMatter(lines, path, problems, kind);
  const lot = { path, kind, lines, header: fm?.data ?? {}, headerLines: fm?.lineOf ?? {}, title: null, sections: [], tasks: [], questions: [] };
  if (!fm) return lot;
  lot.sections = findSections(lines, mask, fm.endIndex + 1, kind);
  const firstSection = lot.sections.length > 0 ? lot.sections[0].line - 1 : lines.length;
  lot.title = readTitle(lines, fm.endIndex + 1, firstSection, ctx);
  const tasks = sectionByKey(lot.sections, 'tasks');
  const questions = sectionByKey(lot.sections, 'questions');
  if (tasks) lot.tasks = readTasks(ctx, tasks.bodyFrom, tasks.bodyTo);
  if (questions) lot.questions = readQuestions(ctx, questions.bodyFrom, questions.bodyTo);
  for (const s of lot.sections) s.text = joinTrimmed(lines.slice(s.bodyFrom, s.bodyTo));
  return lot;
}
