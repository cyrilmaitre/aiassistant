// Rules that need git: a done lot is fully merged, and ids are never reused.
import { isAncestor, mergeBase, refExists } from '../git.mjs';
import { gitSource } from '../source.mjs';
import { loadRepo } from '../load.mjs';
import { MAIN_REF } from '../config.mjs';
import { allItems } from '../registers.mjs';
import { isOpen } from './questions.mjs';

export { MAIN_REF };
const FINISHED_STATES = ['x', '-', '>'];

function branchRefs(root, branch) {
  return [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`].filter((ref) => refExists(root, ref));
}

function checkBranchesMerged(root, lot, problems) {
  const at = lot.headerLines.branches ?? 1;
  for (const branch of Array.isArray(lot.header.branches) ? lot.header.branches : []) {
    const refs = branchRefs(root, branch);
    if (refs.length === 0) problems.error(lot.path, at, `done lot: branch ${branch} does not exist (no local or origin ref)`);
    for (const ref of refs) {
      if (!isAncestor(root, ref, MAIN_REF)) problems.error(lot.path, at, `done lot: branch ${branch} (${ref}) is not merged into ${MAIN_REF}`);
    }
  }
}

/** A lot with status done: every task finished, no open question, every branch merged. */
export function checkDone(root, lot, problems) {
  if (lot.header.status !== 'done') return;
  for (const task of lot.tasks) {
    if (!FINISHED_STATES.includes(task.state)) problems.error(lot.path, task.line, `done lot: task ${task.id} is not finished ([${task.state}])`);
  }
  for (const q of lot.questions.filter(isOpen)) problems.error(lot.path, q.line, `done lot: question ${q.id} is still open`);
  if (typeof lot.header.done === 'string' && lot.header.done === '') problems.warn(lot.path, lot.headerLines.done ?? 1, 'done lot: the done date is empty');
  if (!refExists(root, MAIN_REF)) problems.error(lot.path, 1, `done lot: ${MAIN_REF} not found, cannot check the merges`);
  else checkBranchesMerged(root, lot, problems);
}

const CLOSED_STATUSES = ['done', 'cancelled'];

function allBranchesMerged(root, branches) {
  return branches.every((branch) => {
    const refs = branchRefs(root, branch);
    return refs.length > 0 && refs.every((ref) => isAncestor(root, ref, MAIN_REF));
  });
}

/** A lot or fix with every task finished, no open question and every branch merged should be closed. */
export function checkReadyToClose(root, lot, problems) {
  if (CLOSED_STATUSES.includes(lot.header.status) || lot.tasks.length === 0) return;
  if (lot.tasks.some((t) => !FINISHED_STATES.includes(t.state)) || lot.questions.some(isOpen)) return;
  const branches = Array.isArray(lot.header.branches) ? lot.header.branches : [];
  if (branches.length === 0 || !refExists(root, MAIN_REF) || !allBranchesMerged(root, branches)) return;
  problems.warn(lot.path, lot.headerLines.status ?? 1, 'every task finished and every branch merged: set status: done and the done date');
}

function missing(before, after) {
  return [...before].filter((id) => !after.has(id));
}

function compareLot(mainLot, lot, problems) {
  const pairs = [
    ['task', mainLot.tasks.map((t) => t.id), lot.tasks.map((t) => t.id)],
    ['question', mainLot.questions.map((q) => q.id), lot.questions.map((q) => q.id)],
  ];
  for (const [kind, before, after] of pairs) {
    for (const id of missing(new Set(before), new Set(after))) {
      problems.error(lot.path, 1, `${kind} ${id} exists on ${MAIN_REF} and must not be deleted (cancel it instead)`);
    }
  }
}

function compareIdeas(mainFiles, ideaFiles, problems) {
  const now = new Set(ideaFiles.flatMap((f) => f.ideas.map((i) => i.number)));
  for (const file of mainFiles) {
    for (const idea of file.ideas.filter((i) => !now.has(i.number))) {
      problems.error(file.path, 1, `idea ${idea.number} exists on ${MAIN_REF} and must not be deleted`);
    }
  }
}

/** The commit to compare with: the merge-base of the checked ref and origin/main (main itself if none). */
function comparisonBase(root, checkedRef) {
  return mergeBase(root, checkedRef, MAIN_REF) ?? MAIN_REF;
}

/**
 * Ids present at the merge-base of `checkedRef` and origin/main must still exist: ids are never
 * deleted, only cancelled. A branch merely behind main is not blamed for what main added since.
 */
export function checkNeverReused(root, repo, problems, checkedRef = 'HEAD') {
  if (!refExists(root, MAIN_REF)) {
    problems.warn('tools/pm', 1, `${MAIN_REF} not found: deleted ids not checked`);
    return;
  }
  const main = loadRepo(gitSource(root, comparisonBase(root, checkedRef)));
  const current = new Map(repo.lots.map((l) => [l.path, l]));
  for (const mainLot of main.lots) {
    const lot = current.get(mainLot.path);
    if (lot) compareLot(mainLot, lot, problems);
    else problems.error(mainLot.path, 1, `lot file exists on ${MAIN_REF} and must not be deleted`);
  }
  compareIdeas(main.ideaFiles, repo.ideaFiles, problems);
  const items = new Set(allItems(repo.registers).map((i) => i.id));
  for (const i of allItems(main.registers)) if (!items.has(i.id)) problems.error(i.path, 1, `${i.id} exists on ${MAIN_REF} and must not be deleted (close it instead)`);
}
