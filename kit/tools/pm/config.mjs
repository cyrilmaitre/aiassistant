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
  buildFolders: [], keepDataDays: 10, minFreeMemGb: 3, types: {}, fixEndTasks: null, checks: {}, agents: {},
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
};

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
