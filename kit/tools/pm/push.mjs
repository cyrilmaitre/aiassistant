// `pm push`: sync, check, whitelist, push HEAD:main (retry on rejection).
import { isWhitelisted } from './branch.mjs';
import { runCheck } from './check.mjs';
import { MAIN } from './config.mjs';
import { commitsAhead, git } from './git.mjs';
import { MAX_ATTEMPTS, pushHead, requireClean, requireDetached, sync } from './pmfolder.mjs';
import { PmError } from './pmerror.mjs';
import { formatProblem } from './report.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';

function committedChanges(root) {
  return git(root, ['diff', '--name-only', '--no-renames', MAIN_REF, 'HEAD']).split('\n').filter(Boolean);
}

/** Throws unless every file changed since origin/main is whitelisted. */
export function requireWhitelisted(root) {
  const outside = committedChanges(root).filter((p) => !isWhitelisted(p));
  if (outside.length > 0) throw new PmError(`refused: files outside the whitelist: ${outside.join(', ')}`);
}

/** Throws unless every changed file is whitelisted and pm check has no error. */
function verify(root) {
  requireWhitelisted(root);
  const { problems } = runCheck({ root });
  if (problems.errorCount > 0) {
    const lines = problems.items.filter((p) => p.level === 'ERROR').map(formatProblem);
    throw new PmError(`refused: pm check found ${problems.errorCount} error(s)\n${lines.join('\n')}`);
  }
}

/** Pushes the commits of the PM folder. Returns the number of commits pushed. */
export function pushPm(root, hooks = {}) {
  requireDetached(root);
  requireClean(root);
  let lastError = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    sync(root);
    const ahead = commitsAhead(root, MAIN_REF, 'HEAD');
    if (ahead === 0) return 0;
    verify(root);
    hooks.beforePush?.(attempt);
    const error = pushHead(root);
    if (error === null) return ahead;
    lastError = error;
  }
  throw new PmError(`push to ${MAIN} rejected ${MAX_ATTEMPTS} times, giving up: ${lastError}`);
}

