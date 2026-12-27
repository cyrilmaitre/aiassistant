// Operations of a PM folder: a git folder whose HEAD is detached on origin/main.
import { git, gitResult, isClean, isDetached } from './git.mjs';
import { MAIN } from './config.mjs';
import { PmError } from './pmerror.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';

export const MAX_ATTEMPTS = 3;

export function requireDetached(root) {
  if (!isDetached(root)) throw new PmError(`this command must run in a PM folder (detached HEAD on ${MAIN_REF}); HEAD is on a branch here`);
}

export function requireClean(root) {
  if (!isClean(root)) throw new PmError('the working tree has uncommitted changes: commit or discard them first');
}

/** Fetches every remote. */
export function fetchAll(root) {
  const r = gitResult(root, ['fetch', '--all', '--prune', '--quiet']);
  if (!r.ok) throw new PmError(`git fetch failed: ${r.err}`);
}

/** pm sync: fetch, then rebase the detached HEAD on origin/main. */
export function sync(root) {
  requireDetached(root);
  fetchAll(root);
  const r = gitResult(root, ['rebase', MAIN_REF]);
  if (!r.ok) {
    gitResult(root, ['rebase', '--abort']);
    throw new PmError(`rebase on ${MAIN_REF} failed (aborted): ${r.err}`);
  }
}

/** Pushes HEAD to main. Returns null on success or the git error text (rejection). */
export function pushHead(root) {
  const r = gitResult(root, ['push', 'origin', `HEAD:${MAIN}`]);
  return r.ok ? null : r.err;
}

/** Drops the last commit (made by this tool, on a clean tree). */
export function dropLastCommit(root) {
  git(root, ['reset', '--hard', '--quiet', 'HEAD~1']);
}
