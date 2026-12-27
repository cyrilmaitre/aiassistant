// The settings of the project: `aiassistant.json` at the root of the repository (AIASSISTANT_CONFIG: another file, for the tests).
// Everything that differs from one project to the next is here; the code holds no project name, path or port.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PmError } from './pmerror.mjs';

export const CODE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CONFIG_NAME = 'aiassistant.json';
export const LANGUAGES = ['en', 'fr'];
export const MERGE_POLICIES = ['ask', 'auto'];
const DEFAULTS = {
  project: '', language: 'en', mainBranch: 'main', docs: 'docs/pm', reports: 'reports', merge: 'ask', port: 8470, trailerSince: '',
  buildFolders: [], keepDataDays: 10, minFreeMemGb: 3, types: {}, fixEndTasks: null, checks: {}, agents: {}, mail: null,
};
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '' && !/[\r\n]/.test(v);
const isPath = (v) => isText(v) && /^[\w.-]+(\/[\w.-]+)*$/.test(v) && !v.split('/').includes('..');
const isTexts = (v) => Array.isArray(v) && v.every(isText);

const RULES = {
  project: [isText, 'the name of the project'],
  language: [(v) => LANGUAGES.includes(v), `one of ${LANGUAGES.join(', ')}`],
  mainBranch: [isPath, 'a branch name'],
  docs: [isPath, 'a folder of the repository, like docs/pm'],
  reports: [(v) => isPath(v) && !v.includes('/'), 'a folder name'],
  merge: [(v) => MERGE_POLICIES.includes(v), `one of ${MERGE_POLICIES.join(', ')}`],
  port: [(v) => Number.isInteger(v) && v > 0 && v < 65536, 'a port number'],
  trailerSince: [(v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'a date YYYY-MM-DD or ""'],
  buildFolders: [(v) => Array.isArray(v) && v.every(isPath), 'a list of folders'],
  keepDataDays: [(v) => Number.isInteger(v) && v > 0, 'a number of days'],
  minFreeMemGb: [(v) => typeof v === 'number' && v >= 0, 'a number'],
  types: [isObject, 'an object, one key per type of lot'],
  fixEndTasks: [(v) => v === null || isTexts(v), 'a list of texts'],
  checks: [isObject, 'an object: { "quick": "<command>", "final": "<command>" }'],
  agents: [isObject, 'an object, one key per agent'],
  mail: [(v) => v === null || isObject(v), 'an object (see the skill `mail`)'],
};

/** `me`: the address of the PO; `requests`: a folder of the mailbox ("" for none); `digestAt`: "08:00" for a mail every day, "" for none. */
const MAIL_DEFAULTS = { me: '', transport: 'outlook', folder: '', orders: 'PM', requests: '', everySeconds: 60, digestAt: '', max: 10 };
const MAIL_RULES = {
  me: [(v) => isText(v) && /^[^\s@<>;,]+@[^\s@<>;,]+$/.test(v), 'the mail address of the PO'],
  transport: [(v) => ['outlook', 'folder'].includes(v), 'outlook or folder'],
  folder: [(v) => typeof v === 'string', 'a path (transport "folder" only)'],
  orders: [(v) => isText(v) && /^[\p{L}\d]+$/u.test(v), 'one word, the start of the subject of an order'],
  requests: [(v) => v === '' || isText(v), 'the name of a folder of the mailbox, or ""'],
  everySeconds: [(v) => Number.isInteger(v) && v >= 10, 'a number of seconds, 10 at least'],
  digestAt: [(v) => v === '' || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v), 'an hour like 08:00, or ""'],
  max: [(v) => Number.isInteger(v) && v > 0 && v < 100, 'a number of questions, 1 to 99'],
};

function validateMail(raw, fail) {
  for (const key of Object.keys(raw)) if (!Object.hasOwn(MAIL_DEFAULTS, key)) fail(`unknown key "mail.${key}"`);
  const mail = { ...MAIL_DEFAULTS, ...raw };
  for (const [key, [ok, expected]] of Object.entries(MAIL_RULES)) if (!ok(mail[key])) fail(`"mail.${key}" must be ${expected}`);
  if (mail.transport === 'folder' && !isText(mail.folder)) fail('"mail.folder" is missing');
  return mail;
}

/** Completes and checks a parsed configuration; throws a PmError that names the first wrong key. */
export function validateSettings(raw) {
  const fail = (text) => { throw new PmError(`${CONFIG_NAME}: ${text}`); };
  if (!isObject(raw)) fail('an object is expected');
  for (const key of Object.keys(raw)) if (!Object.hasOwn(DEFAULTS, key) && key !== '$schema') fail(`unknown key "${key}"`);
  const config = { ...DEFAULTS, ...raw };
  for (const [key, [ok, expected]] of Object.entries(RULES)) if (!ok(config[key])) fail(`"${key}" must be ${expected}`);
  if (Object.keys(config.types).length === 0) fail('"types" needs at least one type of lot');
  for (const [name, type] of Object.entries(config.types)) {
    if (!/^[a-z]+$/.test(name) || name === 'fix') fail(`type "${name}": lowercase letters only, and not "fix" (built in)`);
    if (!isText(type?.title)) fail(`type "${name}": "title" is missing`);
    if (type.endTasks !== undefined && !isTexts(type.endTasks)) fail(`type "${name}": "endTasks" must be a list of texts`);
  }
  for (const key of ['quick', 'final']) if (!isText(config.checks[key])) fail(`"checks.${key}" is missing: the command to run`);
  if (Object.keys(config.agents).length === 0) fail('"agents" needs at least one agent');
  if (config.mail) config.mail = validateMail(config.mail, fail);
  return config;
}

export function loadSettings(path = process.env.AIASSISTANT_CONFIG || join(CODE_ROOT, CONFIG_NAME)) {
  let text;
  try { text = readFileSync(path, 'utf8'); } catch { throw new PmError(`${path} not found: run the installer of aiassistant, or create the file`); }
  let raw;
  try { raw = JSON.parse(text); } catch (e) { throw new PmError(`${CONFIG_NAME}: not valid JSON: ${e.message}`); }
  return validateSettings(raw);
}

function loadOrExit() {
  try { return loadSettings(); } catch (e) {
    if (!(e instanceof PmError)) throw e;
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}

export const settings = loadOrExit();
export const MAIN = settings.mainBranch;
export const MAIN_REF = `origin/${MAIN}`;
export const DOCS = settings.docs;
export const TYPES = Object.keys(settings.types);
export const AGENT_NAMES = Object.keys(settings.agents);
