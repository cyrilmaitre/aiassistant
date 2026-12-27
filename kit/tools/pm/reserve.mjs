// Reservation of a number: write the file, commit, push HEAD:main at once; on rejection recompute and retry.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runCheck } from './check.mjs';
import { MAIN } from './config.mjs';
import { git } from './git.mjs';
import { MAX_ATTEMPTS, dropLastCommit, pushHead, requireClean, requireDetached, sync } from './pmfolder.mjs';
import { PmError } from './pmerror.mjs';
import { requireWhitelisted } from './push.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';

function writeAll(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

function discard(root, files) {
  git(root, ['reset', '--hard', '--quiet']);
  for (const path of Object.keys(files)) rmSync(join(root, path), { force: true });
}

/** Refuses a change that would not pass `pm check` on the files it touches. */
function verifyWritten(root, files) {
  const { problems } = runCheck({ root });
  const mine = problems.items.filter((p) => p.level === 'ERROR' && p.file in files);
  if (mine.length === 0) return;
  discard(root, files);
  throw new PmError(`the generated file does not pass pm check: ${mine.map((p) => `${p.file}:${p.line} ${p.message}`).join('; ')}`);
}

/** A reservation pushes HEAD: refuse local commits ahead of origin/main (they would skip the whitelist). */
function requireAtMain(root) {
  if (git(root, ['rev-parse', 'HEAD']).trim() === git(root, ['rev-parse', MAIN_REF]).trim()) return;
  throw new PmError(`HEAD has local commits ahead of ${MAIN_REF}: run \`pm push\` first (or reset the folder on ${MAIN_REF})`);
}

/** Same whitelist check as pm push, on everything that would be pushed; drops the reservation commit when refused. */
function requireWhitelistedOrDrop(root) {
  try {
    requireWhitelisted(root);
  } catch (e) {
    dropLastCommit(root);
    throw e;
  }
}

/**
 * Runs `build(root)` (returns { files, message, result }) on a freshly synced folder, commits and pushes.
 * `hooks.beforePush(attempt)` is a seam for tests (a concurrent push).
 */
export function reserveAndPush(root, build, hooks = {}) {
  requireDetached(root);
  requireClean(root);
  let lastError = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    sync(root);
    requireAtMain(root);
    const built = build(root);
    writeAll(root, built.files);
    verifyWritten(root, built.files);
    git(root, ['add', '--', ...Object.keys(built.files)]);
    git(root, ['commit', '--quiet', '-m', built.message]);
    hooks.beforePush?.(attempt);
    requireWhitelistedOrDrop(root);
    const error = pushHead(root);
    if (error === null) return built.result;
    lastError = error;
    dropLastCommit(root);
  }
  throw new PmError(`push to ${MAIN} rejected ${MAX_ATTEMPTS} times, giving up: ${lastError}`);
}
