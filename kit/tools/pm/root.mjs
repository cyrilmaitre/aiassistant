// Where the work happens on this machine: the main checkout, and beside it one folder per lot, the PM folders and the
// data folder, all named `<main checkout>-<suffix>`. Found from git, also from a worktree; AIASSISTANT_REPO overrides it
// (needed when the PM folders are clones instead of worktrees). Always with forward slashes, on Windows too.
import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { CODE_ROOT } from './config.mjs';

const slashes = (path) => path.replace(/\\/g, '/').replace(/\/+$/, '');
let found = null;

function fromGit() {
  try {
    const dir = execFileSync('git', ['-C', CODE_ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return basename(dir) === '.git' ? dirname(dir) : CODE_ROOT;
  } catch { return CODE_ROOT; }
}

/** The main checkout; the lot folders and PM folders are `<repo>-<suffix>` next to it. */
export function repoDir(env = process.env) {
  if (env.AIASSISTANT_REPO) return slashes(env.AIASSISTANT_REPO);
  found ??= slashes(fromGit());
  return found;
}

/** The folder that holds the main checkout. */
export const rootDir = (env = process.env) => dirname(repoDir(env));

/** A short name for this project, used in the names of timers, sessions and state folders of the machine. */
export const projectKey = (env = process.env) => basename(repoDir(env)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
