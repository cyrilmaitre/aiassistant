// `pm merged`: which branches are merged, which done tasks are in main.
import { settings } from './config.mjs';
import { commitsAhead, isAncestor, refExists, tryGit } from './git.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';

const TRAILER = /^Lot-Task:\s*([a-z]+-\d+)\/([TF]\d+)\s*$/gm;

/** Reads the Lot-Task trailers of `ref` once; `has(lotId, taskId)` answers from the cache. */
export function makeTrailerIndex(root, ref = MAIN_REF) {
  let cache = null;
  const load = () => {
    if (cache) return cache;
    cache = new Set();
    const log = tryGit(root, ['log', ref, '--format=%B']) ?? '';
    for (const m of log.matchAll(TRAILER)) cache.add(`${m[1]}/${m[2]}`);
    return cache;
  };
  return { has: (lotId, taskId) => load().has(`${lotId}/${taskId}`) };
}

/**
 * "In main" of a task: 'yes' ([x] and a trailer), '?' (done before `trailerSince` of the settings, no trailer),
 * 'no' (done after the start date without trailer: a warning), '-' (not done).
 */
export function taskInMain(lot, task, trailers) {
  if (task.state !== 'x') return '-';
  if (trailers.has(lot.header.id, task.id)) return 'yes';
  return (task.info.done ?? '') < settings.trailerSince ? '?' : 'no';
}

function branchInfo(root, name, mainRef) {
  const refs = [`refs/remotes/origin/${name}`, `refs/heads/${name}`].filter((r) => refExists(root, r));
  if (refs.length === 0) return { name, exists: false, merged: false, ahead: 0 };
  const merged = refs.every((r) => isAncestor(root, r, mainRef));
  const ahead = Math.max(...refs.map((r) => commitsAhead(root, mainRef, r)));
  return { name, exists: true, merged, ahead };
}

/** Report for one lot or fix: { id, status, branches, tasks, warnings }. */
export function mergedForLot(root, lot, trailers, mainRef = MAIN_REF) {
  const branches = (Array.isArray(lot.header.branches) ? lot.header.branches : []).map((b) => branchInfo(root, b, mainRef));
  const tasks = lot.tasks.map((t) => ({ id: t.id, state: t.state, inMain: taskInMain(lot, t, trailers) }));
  const warnings = tasks.filter((t) => t.inMain === 'no').map((t) => `${lot.header.id}#${t.id} is [x] but no commit of ${mainRef} has the trailer Lot-Task: ${lot.header.id}/${t.id}`);
  return { id: lot.header.id, status: lot.header.status, branches, tasks, warnings };
}

/** Report for all lots of `repo` (or only `onlyId`). Exposed for the PO page. */
export function mergedReport(root, repo, { onlyId = null, mainRef = MAIN_REF } = {}) {
  const trailers = makeTrailerIndex(root, mainRef);
  return repo.lots.filter((l) => !onlyId || l.header.id === onlyId).map((l) => mergedForLot(root, l, trailers, mainRef));
}

export function formatMerged(reports) {
  const out = [];
  for (const r of reports) {
    out.push(`${r.id} (${r.status})`);
    for (const b of r.branches) {
      out.push(`  branch ${b.name}: ${!b.exists ? 'not found' : b.merged ? 'merged' : `NOT merged, ${b.ahead} commit(s) ahead`}`);
    }
    for (const t of r.tasks) out.push(`  ${t.id} [${t.state}] in main: ${t.inMain}`);
    for (const w of r.warnings) out.push(`  WARN ${w}`);
  }
  return out;
}
