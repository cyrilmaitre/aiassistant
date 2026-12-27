// Thin git access: every call runs `git` in the given repository root, never anywhere else.
import { execFileSync } from 'node:child_process';

const MAX_BUFFER = 64 * 1024 * 1024;

/** Runs git and returns stdout; throws when git fails. */
export function git(root, args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** Runs git and returns stdout, or null when git fails. */
export function tryGit(root, args) {
  try {
    return git(root, args);
  } catch {
    return null;
  }
}

export function refExists(root, ref) {
  return tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) !== null;
}

/** True when `ancestor` is reachable from `descendant`. */
export function isAncestor(root, ancestor, descendant) {
  return tryGit(root, ['merge-base', '--is-ancestor', ancestor, descendant]) !== null;
}

export function mergeBase(root, a, b) {
  const out = tryGit(root, ['merge-base', a, b]);
  return out === null ? null : out.trim();
}

export function currentBranch(root) {
  const out = tryGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return out === null ? null : out.trim();
}

function lines(text) {
  return text.split('\n').filter((l) => l.length > 0);
}

/** Files that differ between `base` and the working tree, plus untracked files. */
export function changedFilesSince(root, base) {
  const tracked = lines(git(root, ['diff', '--name-only', '--no-renames', base]));
  const untracked = lines(git(root, ['ls-files', '--others', '--exclude-standard']));
  return [...new Set([...tracked, ...untracked])].sort();
}

/** Content of a file at a ref, or null when it does not exist there. */
export function showFile(root, ref, path) {
  return tryGit(root, ['show', `${ref}:${path}`]);
}

/** Paths of the files directly inside `dir` at a ref (empty when the folder does not exist). */
export function listTreeFiles(root, ref, dir) {
  const out = tryGit(root, ['ls-tree', '--name-only', ref, `${dir}/`]);
  return out === null ? [] : lines(out);
}

/** Runs git and returns { ok, out, err } instead of throwing. */
export function gitResult(root, args) {
  try {
    return { ok: true, out: git(root, args), err: '' };
  } catch (e) {
    return { ok: false, out: '', err: String(e.stderr || e.message).trim() };
  }
}

/** True when HEAD is detached (the state of a PM folder). */
export function isDetached(root) {
  return tryGit(root, ['symbolic-ref', '-q', 'HEAD']) === null;
}

export function isClean(root) {
  return (tryGit(root, ['status', '--porcelain']) ?? 'x').trim() === '';
}

/** Names of the local branches and of every remote-tracking branch (symbolic HEAD refs excluded). */
export function allBranchRefs(root) {
  const out = tryGit(root, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes']) ?? '';
  return lines(out).filter((r) => !r.endsWith('/HEAD'));
}

/** Number of commits in `to` that are not in `from`. */
export function commitsAhead(root, from, to) {
  return Number((tryGit(root, ['rev-list', '--count', `${from}..${to}`]) ?? '0').trim());
}

export function headSha(root, ref = 'HEAD') {
  const out = tryGit(root, ['rev-parse', '--short', ref]);
  return out === null ? null : out.trim();
}
