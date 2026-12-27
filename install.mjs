#!/usr/bin/env node
// Installs or updates the kit in a project: `node install.mjs <project folder> [options]`. The project keeps its own copy.
//   --name "<name>"  --language <en|fr>  --main <branch>  --docs <folder>  --quick "<command>"  --final "<command>"
//                    (first installation only: they fill aiassistant.json, which is yours afterwards)
//   --dry-run        says what would change, writes nothing
//   --force          also overwrites the files of the kit that were changed in the project
// Never touched once created: aiassistant.json, .claude/skills/project-rules/. A file that exists and is not from the kit
// is never overwritten without --force. aiassistant.lock.json holds the fingerprints of the installed files.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const KIT = join(HERE, 'kit');
const LOCK = 'aiassistant.lock.json';
const CONFIG = 'aiassistant.json';
const RULES = '.claude/skills/project-rules/SKILL.md';
const START = '<!-- aiassistant:start -->';
const END = '<!-- aiassistant:end -->';
const VALUES = ['name', 'language', 'main', 'docs', 'quick', 'final'];

export class InstallError extends Error {}

const sha = (data) => createHash('sha256').update(data).digest('hex');
/** The fingerprint ignores the line ends: git may change them on Windows. */
const fingerprint = (path) => sha(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
const kitFiles = () => readdirSync(KIT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => join(e.parentPath ?? e.path, e.name).slice(KIT.length + 1).replace(/\\/g, '/')).sort();

function parse(argv) {
  const options = { force: false, dryRun: false };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--force') options.force = true;
    else if (argv[i] === '--dry-run') options.dryRun = true;
    else if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      if (!VALUES.includes(key) || argv[i + 1] === undefined) throw new InstallError(`unknown option or missing value: ${argv[i]}`);
      i += 1;
      options[key] = argv[i];
    } else rest.push(argv[i]);
  }
  if (rest.length !== 1) throw new InstallError('usage: node install.mjs <project folder> [--name …] [--language en|fr] [--main …] [--docs …] [--quick …] [--final …] [--dry-run] [--force]');
  return { target: resolve(rest[0]), options };
}

export function defaultConfig(target, o) {
  const fr = o.language === 'fr';
  return {
    project: o.name ?? basename(target), language: o.language ?? 'en', mainBranch: o.main ?? 'main', docs: o.docs ?? 'docs/pm', reports: 'reports',
    merge: 'ask', port: 8470, buildFolders: [],
    types: {
      app: { title: fr ? "L'application" : 'The application' },
      ops: { title: fr ? 'Outils et exploitation' : 'Tools and operations' },
    },
    checks: { quick: o.quick ?? 'npm test', final: o.final ?? 'npm test' },
    agents: { claude: { command: ['claude'], prompt: 'argument', pmFolder: 'pm-claude' } },
  };
}

function readLock(target) {
  const path = join(target, LOCK);
  if (!existsSync(path)) return { files: {} };
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { throw new InstallError(`${LOCK} is not valid JSON: restore it from git`); }
}

/** The text of AGENTS.md with the block of the kit inserted, or replaced. */
export function withBlock(text, block) {
  const full = `${START}\n${block.trim()}\n${END}`;
  const from = text.indexOf(START);
  const to = text.indexOf(END);
  if (from >= 0 && to > from) return text.slice(0, from) + full + text.slice(to + END.length);
  if (from >= 0 || to >= 0) throw new InstallError('AGENTS.md: one of the two aiassistant marks is missing, repair it by hand');
  return `${text.trim() === '' ? '# Instructions for the agents' : text.trimEnd()}\n\n${full}\n`;
}

export function install(target, options = {}, out = console.log) {
  if (!existsSync(join(target, '.git'))) throw new InstallError(`${target} is not the root of a git repository`);
  if (target === HERE) throw new InstallError('install the kit in another project, not in itself');
  if (existsSync(join(target, CONFIG)) && VALUES.some((k) => options[k] !== undefined)) throw new InstallError(`${CONFIG} exists: edit it, the options only fill a new one`);
  const lock = readLock(target);
  const files = {};
  const kept = [];
  const done = { created: [], updated: [], removed: [] };
  const write = (path, data, mode) => {
    if (options.dryRun) return;
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), data);
    if (mode) chmodSync(join(target, path), mode);
  };

  for (const path of kitFiles()) {
    const from = join(KIT, path);
    const to = join(target, path);
    const wanted = fingerprint(from);
    const known = lock.files[path];
    if (existsSync(to)) {
      const present = fingerprint(to);
      if (present === wanted) { files[path] = wanted; continue; }
      if (present !== known && !options.force) { kept.push(path); if (known) files[path] = known; continue; }
      done.updated.push(path);
    } else done.created.push(path);
    write(path, readFileSync(from), statSync(from).mode & 0o777);
    files[path] = wanted;
  }
  for (const [path, known] of Object.entries(lock.files)) {
    if (Object.hasOwn(files, path) || kept.includes(path) || !existsSync(join(target, path))) continue;
    if (fingerprint(join(target, path)) !== known && !options.force) { kept.push(path); continue; }
    if (!options.dryRun) rmSync(join(target, path));
    done.removed.push(path);
  }

  const once = (path, data) => { if (!existsSync(join(target, path))) { write(path, data); done.created.push(path); } };
  once(CONFIG, `${JSON.stringify(defaultConfig(target, options), null, 2)}\n`);
  once(RULES, readFileSync(join(HERE, 'scaffold', 'project-rules', 'SKILL.md')));
  const agentsFile = join(target, 'AGENTS.md');
  const before = existsSync(agentsFile) ? readFileSync(agentsFile, 'utf8') : '';
  const after = withBlock(before, readFileSync(join(HERE, 'scaffold', 'agents-block.md'), 'utf8'));
  if (after !== before) { write('AGENTS.md', after); done[before === '' ? 'created' : 'updated'].push('AGENTS.md'); }
  const claude = join(target, 'CLAUDE.md');
  if (!existsSync(claude)) once('CLAUDE.md', '@AGENTS.md\n');
  else if (!readFileSync(claude, 'utf8').includes('AGENTS.md')) out('note: CLAUDE.md does not mention AGENTS.md: add the line "@AGENTS.md" so that Claude Code reads the block');
  write(LOCK, `${JSON.stringify({ files }, null, 2)}\n`);

  const verb = options.dryRun ? 'would be ' : '';
  for (const [what, list] of Object.entries(done)) if (list.length > 0) out(`${list.length} file(s) ${verb}${what}`);
  for (const path of kept) out(`kept, changed in the project: ${path} (--force to overwrite)`);
  if (Object.values(done).every((l) => l.length === 0)) out('up to date');
  return { ...done, kept };
}

function main() {
  const { target, options } = parse(process.argv.slice(2));
  const first = !existsSync(join(target, LOCK));
  install(target, options);
  if (first && !options.dryRun) {
    console.log(`\nNext, in ${target}:
  1. complete ${CONFIG} (types of lots, checks) and ${RULES}
  2. commit and push to the main branch
  3. node tools/pm.mjs setup      creates the PM folders beside the repository
  4. node tools/pm.mjs serve      the page; then ask your agent to create a first lot`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (e) {
    if (!(e instanceof InstallError)) throw e;
    console.error(`error: ${e.message}`);
    process.exitCode = 1;
  }
}
