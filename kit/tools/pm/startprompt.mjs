// The "start prompt" of one or several lots: a template filled with the lots' headers, for the PO to paste
// to a new orchestrator; the "resume prompt" puts a resume paragraph before it.
import { loadAgents } from '../agents/config.mjs';
import { settings } from './config.mjs';
import { PmError } from './pmerror.mjs';
import { repoDir } from './root.mjs';
import { worktreeSource } from './source.mjs';
import { fill, LANG_DIR, projectWords, readLang, vocab } from './vocab.mjs';

/** The main checkout; worktrees and PM folders are `<FOLDER_ROOT>-<suffix>`. */
export const FOLDER_ROOT = repoDir();
export const TEMPLATE_PATH = `${LANG_DIR}/start-prompt.md`;
export const RESUME_TEMPLATE_PATH = `${LANG_DIR}/resume-prompt.md`;

/** The agents a prompt can be written for: the ones of the settings. */
export const AGENTS = loadAgents();
const DEFAULT_AGENT = Object.keys(AGENTS)[0];

/** Prefix of the shared branch when one session treats several lots. */
export const BATCH_PREFIX = 'batch-';

function readShipped(source, root, path, fileName) {
  return source.readFile(path)
    ?? worktreeSource(root).readFile(path)
    ?? readLang(fileName);
}

/** The template of the served ref, else of the working tree of `root`, else the one shipped next to this module. */
export function readTemplate(source, root) {
  return readShipped(source, root, TEMPLATE_PATH, 'start-prompt.md');
}

/** The resume paragraph, read like the start template. */
export function readResumeTemplate(source, root) {
  return readShipped(source, root, RESUME_TEMPLATE_PATH, 'resume-prompt.md');
}

/** The agent whose PM folder the prompt names: `--agent` when given (must be in `table`), else the lot's owner, else the first agent of the settings. */
export function agentFor(lots, agent, table = AGENTS) {
  if (agent !== undefined && agent !== null) {
    if (!Object.hasOwn(table, agent)) throw new PmError(`unknown agent: ${agent} (known: ${Object.keys(table).join(', ')})`);
    return agent;
  }
  const owner = lots[0]?.header.owner;
  return Object.hasOwn(table, owner) ? owner : DEFAULT_AGENT;
}

/** The batch paragraph, in the language of the project. */
const BATCH_TEMPLATE = readLang('batch-prompt.md');

function batchParagraph(ids, branch) {
  return fill(BATCH_TEMPLATE, { ids: ids.join(', '), branch });
}

/** Where the work of these lots happens: { ids, branch, worktree } (one lot: its branch; several: batch-<first id>). */
export function workPlace(lots) {
  const first = lots[0].header;
  const ids = lots.map((l) => String(l.header.id ?? ''));
  const branches = Array.isArray(first.branches) ? first.branches : [];
  const branch = lots.length > 1 ? `${BATCH_PREFIX}${ids[0]}` : String(branches[0] ?? first.name ?? '');
  return { ids, branch, worktree: `${FOLDER_ROOT}-${lots.length > 1 ? branch : ids[0]}` };
}

function valuesOf(lots, agent, table = AGENTS) {
  const first = lots[0].header;
  const { ids, branch, worktree } = workPlace(lots);
  const several = lots.length > 1;
  const values = {
    ...projectWords,
    id: ids.join(', '),
    title: several ? lots.map((l) => `${l.header.id} : ${l.header.title ?? ''}`).join(' ; ') : String(first.title ?? ''),
    subject: several ? fill(vocab.prompt.subjectMany, { ids: ids.join(', ') }) : fill(vocab.prompt.subjectOne, { id: ids[0], title: String(first.title ?? '') }),
    repo: FOLDER_ROOT,
    firstId: ids[0],
    lotFile: lots[0].path,
    lotFiles: lots.map((l) => l.path).join(', '),
    plural: several ? 's' : '',
    trailer: several ? vocab.prompt.trailerMany : ids[0],
    branch,
    batch: several ? batchParagraph(ids, branch) : '',
    worktree,
    pmFolder: `${FOLDER_ROOT}-${table[agent].pmFolder}`,
  };
  return { ...values, mergeRule: fill(vocab.prompt.merge[settings.merge], values) };
}

/**
 * Fills the placeholders ({subject} {mergeRule} {lotFiles} {plural} {trailer} {branch} {batch} {worktree} {pmFolder},
 * and {id} {title} {lotFile}) for one lot or a list of lots treated in one session on one branch.
 */
export function renderStartPrompt(template, lotOrLots, { agent, agents = AGENTS } = {}) {
  const lots = Array.isArray(lotOrLots) ? lotOrLots : [lotOrLots];
  if (lots.length === 0) throw new PmError('no lot given');
  return fill(template, valuesOf(lots, agentFor(lots, agent, agents), agents));
}

/** The prompt of a new session that takes over a started lot: the resume paragraph, then the start prompt. */
export function renderResumePrompt(resumeTemplate, template, lotOrLots, options = {}) {
  const lots = Array.isArray(lotOrLots) ? lotOrLots : [lotOrLots];
  const agents = options.agents ?? AGENTS;
  const values = valuesOf(lots, agentFor(lots, options.agent, agents), agents);
  return `${fill(resumeTemplate, values).replace(/\n*$/, '\n\n')}${renderStartPrompt(template, lots, options)}`;
}
