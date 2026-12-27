// Reader of the tasks zone: `### [state] Tn — title`, an info line, a free description.
import { splitBlocks } from './blocks.mjs';
import { looksLikeInfoLine, parseInfoLine } from './infoline.mjs';
import { joinTrimmed } from './text.mjs';
import { vocab } from './vocab.mjs';

const TITLE = /^### \[([ ~x\-!>])\] ([TF]\d+) — (\S.*?)\s*$/;

function readTask(block, ctx) {
  const { lines, file, problems } = ctx;
  const m = TITLE.exec(lines[block.start]);
  if (!m) {
    problems.error(file, block.start + 1, `malformed task title (expected "### [ ] T1 — Title"): ${lines[block.start]}`);
    return null;
  }
  let bodyStart = block.start + 1;
  let info = {};
  let infoLine = null;
  if (bodyStart < block.end && looksLikeInfoLine(lines[bodyStart])) {
    infoLine = bodyStart + 1;
    info = parseInfoLine(lines[bodyStart], vocab.taskInfoKeys, { file, line: infoLine }, problems);
    bodyStart += 1;
  }
  return {
    id: m[2],
    state: m[1],
    title: m[3],
    line: block.start + 1,
    endLine: block.end,
    info,
    infoLine,
    description: joinTrimmed(lines.slice(bodyStart, block.end)),
  };
}

/** Reads all tasks of the zone [from, to). Malformed titles are reported and skipped. */
export function readTasks(ctx, from, to) {
  const { blocks } = splitBlocks(ctx.lines, ctx.mask, from, to);
  const tasks = [];
  for (const block of blocks) {
    const task = readTask(block, ctx);
    if (!task) continue;
    if (tasks.some((t) => t.id === task.id)) {
      ctx.problems.error(ctx.file, task.line, `duplicate task id: ${task.id}`);
    }
    tasks.push(task);
  }
  return tasks;
}
