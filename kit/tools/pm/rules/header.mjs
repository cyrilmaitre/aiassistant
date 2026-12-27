// Rules on the front matter values of a lot.
import { AGENT_NAMES, TYPES } from '../config.mjs';
import { isIsoDate } from '../vocab.mjs';

export const FIX_TYPE = 'fix';
export const STATUSES = ['planned', 'ready', 'in_progress', 'done', 'on_hold', 'cancelled'];
export const PO_TESTS = ['none', 'todo', 'ok', 'ko'];
export const OWNERS = [...AGENT_NAMES, 'po'];

const SCALAR_KEYS = ['id', 'name', 'title', 'summary', 'type', 'status', 'po_test', 'owner', 'waits', 'created', 'done', 'priority'];
const LIST_KEYS = ['branches', 'depends_on', 'soft_depends_on', 'adr', 'sources', 'aliases'];
const WORDS = '[a-z0-9]+(?:-[a-z0-9]+){1,3}';
const LOT_FILE_NAME = new RegExp(`^lot-(${TYPES.join('|')})-(\\d{2,})-(${WORDS})$`);
const FIX_FILE_NAME = new RegExp(`^(fix)-(\\d{2,})-(${WORDS})$`);
const ENUMS = { type: [...TYPES, FIX_TYPE], status: STATUSES, po_test: PO_TESTS, owner: OWNERS };
const NON_EMPTY = ['id', 'name', 'title', 'summary'];

function checkShapes(lot, problems) {
  const { header: h, headerLines: at, path } = lot;
  for (const key of SCALAR_KEYS) {
    if (key in h && typeof h[key] !== 'string') problems.error(path, at[key], `${key} must be a single value, not a list`);
  }
  for (const key of LIST_KEYS) {
    if (key in h && !Array.isArray(h[key])) problems.error(path, at[key], `${key} must be a list like [a, b]`);
  }
  for (const key of NON_EMPTY) {
    if (h[key] === '') problems.error(path, at[key], `${key} must not be empty`);
  }
}

function checkEnums(lot, problems) {
  for (const [key, allowed] of Object.entries(ENUMS)) {
    const value = lot.header[key];
    if (typeof value === 'string' && !allowed.includes(value)) {
      problems.error(lot.path, lot.headerLines[key], `invalid ${key}: ${value} (allowed: ${allowed.join(', ')})`);
    }
  }
}

function checkDates(lot, problems) {
  const { header: h, headerLines: at, path } = lot;
  if (typeof h.created === 'string' && !isIsoDate(h.created)) problems.error(path, at.created, `created is not an ISO date: ${h.created}`);
  if (typeof h.done === 'string' && h.done !== '' && !isIsoDate(h.done)) problems.error(path, at.done, `done is not an ISO date: ${h.done}`);
  if (typeof h.priority === 'string' && !/^-?\d+$/.test(h.priority)) problems.error(path, at.priority, `priority must be an integer: ${h.priority}`);
}

function checkNames(lot, problems) {
  const { header: h, headerLines: at, path, fileName } = lot;
  const m = (lot.kind === 'fix' ? FIX_FILE_NAME : LOT_FILE_NAME).exec(fileName);
  if (!m) {
    const shape = lot.kind === 'fix' ? 'fix-<index>-<2 to 4 words>' : `lot-<type>-<index>-<2 to 4 words> (types: ${TYPES.join(', ')})`;
    problems.error(path, 1, `file name must be ${shape}.md: ${fileName}`);
    return;
  }
  const shortId = `${m[1]}-${m[2]}`;
  if (typeof h.id === 'string' && h.id !== shortId) problems.error(path, at.id, `id ${h.id} does not match the file name (expected ${shortId})`);
  if (typeof h.name === 'string' && h.name !== fileName) problems.error(path, at.name, `name ${h.name} does not match the file name (expected ${fileName})`);
  if (typeof h.type === 'string' && h.type !== m[1]) problems.error(path, at.type, `type ${h.type} does not match the file name (expected ${m[1]})`);
}

/** Rules on one lot's front matter: names, allowed values, dates. */
export function checkHeader(lot, problems) {
  checkShapes(lot, problems);
  checkEnums(lot, problems);
  checkDates(lot, problems);
  checkNames(lot, problems);
}

/** Ids and names must be unique across all lots. */
export function checkUniqueIds(lots, problems) {
  for (const key of ['id', 'name']) {
    const seen = new Map();
    for (const lot of lots) {
      const value = lot.header[key];
      if (typeof value !== 'string' || value === '') continue;
      if (seen.has(value)) {
        problems.error(lot.path, lot.headerLines[key], `duplicate ${key} ${value} (also in ${seen.get(value)})`);
      } else seen.set(value, lot.path);
    }
  }
}
