// `pm check --branch`: a lot branch must not touch the files that only main may change.
import { DOCS, settings } from './config.mjs';
import { changedFilesSince, mergeBase } from './git.mjs';
import { isRegisterPath } from './registers.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';

/** The folders and files of the project management: written on the main branch only, by `pm push`. */
const FOLDERS = ['lots', 'fixes', settings.reports, 'machines', 'ongoing', 'cards'].map((name) => `${DOCS}/${name}/`);
const FILES = ['LOTS', 'IDEAS'].map((name) => ({ start: `${DOCS}/${name}`, end: '.md' }));

export function isWhitelisted(path) {
  return FOLDERS.some((folder) => path.startsWith(folder)) || isRegisterPath(path)
    || FILES.some(({ start, end }) => path.startsWith(start) && path.endsWith(end) && !path.slice(start.length).includes('/'));
}

/** Adds to `problems` one error per whitelisted file changed since the merge base with main. */
export function checkBranch(root, problems) {
  const base = mergeBase(root, 'HEAD', MAIN_REF);
  if (base === null) {
    problems.error('tools/pm', 1, `cannot find the merge base of HEAD and ${MAIN_REF}`);
    return;
  }
  const touched = changedFilesSince(root, base).filter(isWhitelisted);
  if (touched.length === 0) return;
  for (const path of touched) problems.error(path, 1, `a lot branch must not change this file (main only, ${MAIN_REF} base ${base.slice(0, 7)})`);
}
