// `pm new-idea "<title>"`: appends an idea to <docs>/IDEAS.md and reserves its number.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOCS } from './config.mjs';
import { isOldIdeaFormat } from './ideas.mjs';
import { highestIdeaNumber, localDate } from './numbering.mjs';
import { PmError } from './pmerror.mjs';
import { reserveAndPush } from './reserve.mjs';
import { splitLines } from './text.mjs';
import { infoLabel, vocab } from './vocab.mjs';

export const IDEAS_PATH = `${DOCS}/IDEAS.md`;

function currentContent(root) {
  const abs = join(root, IDEAS_PATH);
  if (!existsSync(abs)) return `# ${vocab.templates.ideasFileTitle}\n`;
  const text = readFileSync(abs, 'utf8');
  if (isOldIdeaFormat(splitLines(text))) throw new PmError(`${IDEAS_PATH} is not in the format of the ideas (tools/pm/lang/<language>/FORMAT.md)`);
  return text;
}

/** Appends the idea. Returns { number, title }. */
export function newIdea(root, title, { now = new Date(), hooks } = {}) {
  const clean = (title ?? '').trim();
  if (clean === '' || /[\r\n]/.test(clean)) throw new PmError('the idea title must be a non-empty single line');
  return reserveAndPush(root, (dir) => {
    const number = highestIdeaNumber(dir) + 1;
    const block = `### ${number} — ${clean}\n${infoLabel(vocab.ideaInfoKeys, 'date')} : ${localDate(now)} · ${infoLabel(vocab.ideaInfoKeys, 'status')} : ${vocab.ideaStatuses.toStudy}\n${vocab.templates.ideaText}\n`;
    const text = `${currentContent(dir).replace(/\n*$/, '\n')}\n${block}`;
    return { files: { [IDEAS_PATH]: text }, message: `docs(ideas): new idea ${number}`, result: { number, title: clean } };
  }, hooks);
}
