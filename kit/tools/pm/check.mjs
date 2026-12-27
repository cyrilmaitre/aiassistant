// `pm check`: loads the files, applies the rules, adds the old-format notices.
import { checkBranch } from './branch.mjs';
import { loadRepo } from './load.mjs';
import { applyRules } from './rules/index.mjs';
import { makeSource } from './source.mjs';

function noteOldFormats(repo, problems) {
  for (const path of [...repo.oldLotFiles, ...repo.oldIdeaFiles]) {
    problems.warn(path, 1, 'not in the format of the lots and ideas: not read');
  }
}

/**
 * Runs the whole check. Options: { root, ref, branch, source }; `source` replaces the file source
 * (the converter checks its output folder this way), git rules still read `root`.
 * Returns { problems, repo }.
 */
export function runCheck({ root, ref = null, branch = false, source = null }) {
  const src = source ?? makeSource(root, ref);
  const repo = loadRepo(src);
  const problems = repo.problems;
  applyRules(root, repo, problems, src.ref ?? 'HEAD');
  noteOldFormats(repo, problems);
  if (branch) checkBranch(root, problems);
  return { problems, repo };
}
