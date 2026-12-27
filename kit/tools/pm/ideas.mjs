// Reader of an idea file: `### n — title`, `Date : … · Statut : …`, text, `Note :`.
import { splitBlocks } from './blocks.mjs';
import { looksLikeInfoLine, parseInfoLine } from './infoline.mjs';
import { fenceMask, joinTrimmed, splitLines } from './text.mjs';
import { isIsoDate, vocab } from './vocab.mjs';

const TITLE = /^### (\d+) — (\S.*?)\s*$/;
const NOTE = new RegExp(`^${vocab.ideaNoteLabel} :`);
const RETAINED = new RegExp(`^${vocab.ideaStatuses.retained} ${vocab.ideaRetainedArrow} (\\S+)$`);

/** Splits "retenue → app-19" and friends. Returns { kind, target } or null when invalid. */
export function parseIdeaStatus(text) {
  const retained = RETAINED.exec(text);
  if (retained) return { kind: 'retained', target: retained[1] };
  for (const [kind, label] of Object.entries(vocab.ideaStatuses)) {
    if (kind !== 'retained' && label === text) return { kind, target: null };
  }
  return null;
}

/** True when the file is a table-based idea file from before the format change. */
export function isOldIdeaFormat(lines) {
  const hasHeadings = lines.some((l) => /^###(?!#)/.test(l));
  return !hasHeadings && lines.some((l) => l.startsWith('|'));
}

function readIdeaInfo(block, ctx) {
  const { lines, file, problems } = ctx;
  const at = block.start + 1;
  if (at >= block.end || !looksLikeInfoLine(lines[at])) {
    problems.error(file, block.start + 1, 'idea has no info line (Date, Status)');
    return { info: {}, bodyStart: block.start + 1 };
  }
  const info = parseInfoLine(lines[at], vocab.ideaInfoKeys, { file, line: at + 1 }, problems);
  if (!info.date || !isIsoDate(info.date)) problems.error(file, at + 1, `idea date is not an ISO date: ${info.date}`);
  return { info, bodyStart: at + 1 };
}

function readIdea(block, ctx) {
  const { lines, file, problems } = ctx;
  const m = TITLE.exec(lines[block.start]);
  if (!m) {
    problems.error(file, block.start + 1, `malformed idea title (expected "### 12 — Title"): ${lines[block.start]}`);
    return null;
  }
  const { info, bodyStart } = readIdeaInfo(block, ctx);
  const status = info.status === undefined ? null : parseIdeaStatus(info.status);
  if (info.status !== undefined && !status) problems.error(file, bodyStart, `invalid idea status: ${info.status}`);
  const noteAt = lines.findIndex((l, i) => i >= bodyStart && i < block.end && !ctx.mask[i] && NOTE.test(l));
  const textEnd = noteAt >= 0 ? noteAt : block.end;
  return {
    number: Number(m[1]),
    title: m[2],
    line: block.start + 1,
    endLine: block.end,
    date: info.date ?? null,
    statusText: info.status ?? null,
    status,
    text: joinTrimmed(lines.slice(bodyStart, textEnd)),
    note: noteAt >= 0 ? joinTrimmed(lines.slice(noteAt, block.end)) : '',
    sourceText: joinTrimmed(lines.slice(block.start, block.end)),
  };
}

/** After the first idea, a `#` or `##` heading would be swallowed by the previous idea: refuse it. */
function rejectStrayHeadings(ctx, blocks) {
  if (blocks.length === 0) return;
  for (let i = blocks[0].start; i < ctx.lines.length; i += 1) {
    if (!ctx.mask[i] && /^##?(?!#)/.test(ctx.lines[i])) {
      ctx.problems.error(ctx.file, i + 1, `unexpected heading between ideas: ${ctx.lines[i]}`);
    }
  }
}

/** Reads an idea file. Returns { format, ideas }; old table files are not parsed. */
export function readIdeaFile(path, text, problems) {
  const lines = splitLines(text);
  if (isOldIdeaFormat(lines)) return { path, format: 'old', ideas: [] };
  const ctx = { file: path, lines, mask: fenceMask(lines), problems };
  const { blocks } = splitBlocks(lines, ctx.mask, 0, lines.length);
  rejectStrayHeadings(ctx, blocks);
  const ideas = [];
  for (const block of blocks) {
    const idea = readIdea(block, ctx);
    if (!idea) continue;
    if (ideas.some((o) => o.number === idea.number)) problems.error(path, idea.line, `duplicate idea number: ${idea.number}`);
    ideas.push(idea);
  }
  return { path, format: 'new', ideas };
}
