// Test helpers: throwaway trees, lot builders, throwaway git repositories with a bare origin.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runCheck } from '../../kit/tools/pm/check.mjs';

export const LOT_PATH = 'assets/lots/lot-app-01-sample-lot.md';

const BASE_HEADER = {
  id: 'app-01', name: 'lot-app-01-sample-lot', title: '"Sample"', summary: '"A sample lot"', type: 'app',
  status: 'planned', po_test: 'none', owner: 'claude', branches: '[lot-app-01-sample-lot]', depends_on: '[]',
  soft_depends_on: '[]', waits: '""', adr: '[]', sources: '[PO 2026-12-13]', aliases: '[]', created: '2026-12-13', done: '""',
};

const BASE_TASKS = '### [ ] T1 — First\nDescription.\n\n### [ ] F1 — Final\n';
const BASE_QUESTIONS = 'Aucune question ouverte.\n';

/** Builds a lot file. `header` overrides keys (undefined removes one); `extra` is appended after "But". */
export function lotText({ header = {}, tasks = BASE_TASKS, questions = BASE_QUESTIONS, extra = '', title = '# Lot app-01 — Sample', sections } = {}) {
  const merged = { ...BASE_HEADER, ...header };
  const head = Object.entries(merged).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n');
  const body = sections ?? `## Tâches\n${tasks}\n## Questions au PO\n${questions}\n## But\nGoal.\n${extra}`;
  return `---\n${head}\n---\n${title}\n\n${body}`;
}

export function tmpDir(prefix = 'pm-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/** Runs `pm check` on a throwaway tree holding `files`; returns the formatted problem lines. */
export function checkFiles(files, options = {}) {
  const root = tmpDir();
  try {
    writeFiles(root, files);
    const { problems } = runCheck({ root, ...options });
    return problems.items.map((p) => `${p.level} ${p.file}:${p.line} ${p.message}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function errorsOf(lines) {
  return lines.filter((l) => l.startsWith('ERROR'));
}

export function checkLot(options, extraFiles = {}) {
  return checkFiles({ [LOT_PATH]: lotText(options), ...extraFiles });
}

export function runGit(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * Creates `<tmp>/origin.git` (bare) and `<tmp>/work` with `files` committed on main and pushed.
 * Never touches the real repository.
 */
export function makeGitRepo(files) {
  const base = tmpDir('pm-git-');
  const origin = join(base, 'origin.git');
  const root = join(base, 'work');
  mkdirSync(root);
  runGit(base, ['init', '--bare', '-b', 'main', origin]);
  runGit(root, ['init', '-b', 'main']);
  for (const [k, v] of [['user.email', 't@example.com'], ['user.name', 'Test'], ['commit.gpgsign', 'false']]) runGit(root, ['config', k, v]);
  runGit(root, ['remote', 'add', 'origin', origin]);
  writeFiles(root, { 'README.txt': 'x\n', ...files });
  commitAll(root, 'initial');
  runGit(root, ['push', '-q', 'origin', 'main']);
  runGit(root, ['fetch', '-q', 'origin']);
  return { root, origin, base, cleanup: () => removeTree(base) };
}

/**
 * Removes a folder; on Windows, waits (10 s at most) for the process that still has it as its current directory:
 * a `git` started by `pm serve` outlives the server for a moment. The maxRetries of rmSync does not cover this case.
 */
export function removeTree(path, timeoutMs = 10000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try { rmSync(path, { recursive: true, force: true }); return; } catch (e) {
      if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e.code) || Date.now() > end) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

export function commitAll(root, message) {
  runGit(root, ['add', '-A']);
  runGit(root, ['commit', '-q', '-m', message]);
}

function configureUser(dir) {
  for (const [k, v] of [['user.email', 't@example.com'], ['user.name', 'Test'], ['commit.gpgsign', 'false']]) runGit(dir, ['config', k, v]);
}

/** Clones the origin of `repo` into `<base>/<name>` (on main). */
export function cloneOrigin(repo, name) {
  const dir = join(repo.base, name);
  runGit(repo.base, ['clone', '-q', repo.origin, dir]);
  configureUser(dir);
  return dir;
}

/** A PM folder: a clone of the origin with HEAD detached on origin/main. */
export function makePmFolder(files) {
  const repo = makeGitRepo(files);
  const pm = cloneOrigin(repo, 'pm');
  runGit(pm, ['checkout', '-q', '--detach', 'origin/main']);
  return { ...repo, pm };
}

/** A commit made by "someone else" in a second clone, pushed to origin main. */
export function pushFromOtherClone(repo, files, message = 'concurrent') {
  const dir = join(repo.base, 'other');
  try { runGit(repo.base, ['clone', '-q', repo.origin, dir]); } catch { runGit(dir, ['pull', '-q', 'origin', 'main']); }
  configureUser(dir);
  runGit(dir, ['pull', '-q', 'origin', 'main']);
  writeFiles(dir, files);
  commitAll(dir, message);
  runGit(dir, ['push', '-q', 'origin', 'HEAD:main']);
}

export function originFiles(repo, dir) {
  return runGit(repo.origin, ['ls-tree', '--name-only', 'main', `${dir}/`]).split('\n').filter(Boolean);
}

export function originFile(repo, path) {
  return runGit(repo.origin, ['show', `main:${path}`]);
}

/** A right machine file, with three sessions allowed. */
export const machineText = () => `---
name: desk
title: Desktop PC
os: linux
os_version: "6.5"
cpu: Sample CPU (8 threads)
memory_gb: 16
disk_free_gb: 100
gpu: Sample GPU
roles: [lot-sessions]
cannot: []
sessions: [claude-1, claude-2, vibe-1]
measured: 2026-12-21
updated: 2026-12-22
---
Measures.
`;
