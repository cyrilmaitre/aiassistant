// Inventory of the machines: one file per machine in <docs>/machines/<name>.md,
// a front matter then a free text. Read and checked by `pm check`.
import { basename } from 'node:path';
import { AGENT_NAMES, DOCS } from './config.mjs';
import { readFrontMatter } from './frontmatter.mjs';
import { Problems } from './problems.mjs';
import { findSecrets } from './secrets.mjs';

export const MACHINES_DIR = `${DOCS}/machines`;
export const OS_VALUES = ['linux', 'windows', 'macos'];
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER = /^\d+(?:\.\d+)?$/;

/** Every key is required (`tailscale` may be "", the lists may be []), but `sessions`: the agents allowed to take work here. */
export const MACHINE_KEYS = {
  name: true, title: true, os: true, os_version: true, cpu: true, memory_gb: true, disk_free_gb: true,
  gpu: true, tailscale: false, roles: true, cannot: true, measured: true, updated: true, sessions: false,
};
const TEXT_KEYS = ['title', 'os_version', 'cpu', 'gpu'];
const LIST_KEYS = ['roles', 'cannot', 'sessions'];
const SESSION = new RegExp(`^(?:${AGENT_NAMES.join('|')})-[1-9]\\d?$`);
const NUMBER_KEYS = ['memory_gb', 'disk_free_gb'];
const DAY_KEYS = ['measured', 'updated'];

/** Reads one machine file; `problems` collects what the front matter reader finds. */
export function readMachine(path, text) {
  const problems = new Problems();
  const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const front = readFrontMatter(lines, path, problems, 'machine', MACHINE_KEYS);
  return { path, fileName: basename(path), data: front?.data ?? {}, lineOf: front?.lineOf ?? {}, text, problems };
}

/** Every file of <docs>/machines/ (a README.md there is skipped), by file name. */
export function readMachines(source) {
  return source.listFiles(MACHINES_DIR)
    .filter((path) => basename(path) !== 'README.md' && path.endsWith('.md'))
    .map((path) => readMachine(path, source.readFile(path) ?? ''))
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}

function checkValues(m, problems) {
  const at = (key) => m.lineOf[key] ?? 1;
  const { data, path } = m;
  const expected = m.fileName.replace(/\.md$/, '');
  if ('name' in data && !NAME.test(data.name)) problems.error(path, at('name'), `name is lowercase kebab-case (a-z, 0-9, -): ${data.name}`);
  else if ('name' in data && data.name !== expected) problems.error(path, at('name'), `name (${data.name}) must be the file name (${expected})`);
  for (const key of TEXT_KEYS) {
    if (key in data && (typeof data[key] !== 'string' || data[key].trim() === '')) problems.error(path, at(key), `${key} must be a non-empty text`);
  }
  if ('os' in data && !OS_VALUES.includes(data.os)) problems.error(path, at('os'), `os must be one of ${OS_VALUES.join(', ')}: ${data.os}`);
  for (const key of NUMBER_KEYS) {
    if (key in data && !(NUMBER.test(data[key]) && Number(data[key]) > 0)) problems.error(path, at(key), `${key} must be a positive number: ${data[key]}`);
  }
  for (const key of DAY_KEYS) {
    if (key in data && !(DAY.test(data[key]) && !Number.isNaN(Date.parse(data[key])))) problems.error(path, at(key), `${key} must be a date AAAA-MM-JJ: ${data[key]}`);
  }
  for (const key of LIST_KEYS) {
    if (key in data && !Array.isArray(data[key])) problems.error(path, at(key), `${key} must be a list: [a, b]`);
  }
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];
  for (const s of sessions) if (!SESSION.test(s)) problems.error(path, at('sessions'), `a session is ${AGENT_NAMES.map((a) => `${a}-<n>`).join(' or ')}: ${s}`);
  if (new Set(sessions).size !== sessions.length) problems.error(path, at('sessions'), 'a session is listed twice');
  if ('tailscale' in data && typeof data.tailscale !== 'string') problems.error(path, at('tailscale'), 'tailscale is the machine name or ""');
}

/** Never a public IP address, an account or a secret in the file (anywhere, body included). */
function checkSecrets(m, problems) {
  for (const found of findSecrets(m.text)) problems.error(m.path, found.line, `${found.what}: not allowed in an inventory file`);
}

/** The rules of the inventory: keys, values, no secret. */
export function checkMachines(machines, problems) {
  for (const m of machines) {
    problems.addAll(m.problems);
    checkValues(m, problems);
    checkSecrets(m, problems);
  }
}
