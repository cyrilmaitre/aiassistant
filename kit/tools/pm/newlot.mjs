// `pm new <type> <description>`: creates a lot or a fix file from a template and reserves its number.
import { AGENT_NAMES, TYPES } from './config.mjs';
import { fileNamesOnAllRefs, FIXES_DIR, highestIndex, localDate, LOTS_DIR, pad } from './numbering.mjs';
import { PmError } from './pmerror.mjs';
import { reserveAndPush } from './reserve.mjs';
import { endTasksOf, vocab } from './vocab.mjs';

export const NEW_TYPES = [...TYPES, 'fix'];
const DESCRIPTION = /^[a-z0-9]+(?:-[a-z0-9]+){1,3}$/;

export function validateNewArgs(type, description) {
  if (!NEW_TYPES.includes(type)) throw new PmError(`unknown type: ${type} (allowed: ${NEW_TYPES.join(', ')})`);
  if (!DESCRIPTION.test(description ?? '')) {
    throw new PmError(`the description must be 2 to 4 lowercase English words joined by dashes (like md-lots-page): ${description}`);
  }
}

function headerLines({ type, id, name, title, today }) {
  return [
    '---', `id: ${id}`, `name: ${name}`, `title: ${title}`, `summary: ${title}`, `type: ${type}`, 'status: planned',
    'po_test: none', `owner: ${AGENT_NAMES[0]}`, `branches: [${name}]`, 'depends_on: []', 'soft_depends_on: []', 'waits: ""',
    'adr: []', 'sources: []', 'aliases: []', `created: ${today}`, 'done: ""', '---',
  ];
}

/** The text of a new lot or fix file; it passes `pm check`. */
export function renderNewFile({ type, index, description, today }) {
  const t = vocab.templates;
  const isFix = type === 'fix';
  const id = isFix ? `fix-${pad(index)}` : `${type}-${pad(index)}`;
  const name = isFix ? `fix-${pad(index)}-${description}` : `lot-${type}-${pad(index)}-${description}`;
  const title = description.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const prefix = isFix ? t.fixTitlePrefix : vocab.lotTitlePrefix;
  const end = endTasksOf(type).map((text, i) => `### [ ] F${i + 1} — ${text}\n`);
  const out = [...headerLines({ type, id, name, title, today }), `# ${prefix} ${id} — ${title}`, ''];
  out.push(`## ${vocab.sections[0].title}`, `### [ ] T1 — ${t.placeholderTask}`, '', ...end);
  out.push(`## ${vocab.sections[1].title}`, t.noOpenQuestion, '');
  out.push(isFix ? `## ${vocab.sections.find((s) => s.key === 'finding').title}` : `## ${vocab.sections.find((s) => s.key === 'goal').title}`, t.toWrite, '');
  return { id, name, path: `${isFix ? FIXES_DIR : LOTS_DIR}/${name}.md`, text: out.join('\n').replace(/\n{3,}/g, '\n\n') };
}

/** Refuses a file name that exists on HEAD or on any local or remote branch. */
export function assertNameFree(root, dir, fileName) {
  if (fileNamesOnAllRefs(root, dir).has(fileName)) throw new PmError(`${dir}/${fileName} already exists on a branch`);
}

/** Creates the file, commits and pushes it. Returns { id, name, path }. */
export function newLot(root, type, description, { now = new Date(), hooks } = {}) {
  validateNewArgs(type, description);
  return reserveAndPush(root, (dir) => {
    const index = highestIndex(dir, type) + 1;
    const file = renderNewFile({ type, index, description, today: localDate(now) });
    assertNameFree(dir, type === 'fix' ? FIXES_DIR : LOTS_DIR, `${file.name}.md`);
    return { files: { [file.path]: file.text }, message: `docs(lots): new ${file.id} (${file.name})`, result: file };
  }, hooks);
}
