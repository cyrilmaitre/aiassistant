// The state the page shows: everything read from one git ref, rebuilt when the ref moves.
import { fingerprint } from '../answers-format.mjs';
import { sourceTexts } from '../answers.mjs';
import { runCheck } from '../check.mjs';
import { gitResult, tryGit } from '../git.mjs';
import { mergedReport } from '../merged.mjs';
import { planRepo } from '../planning.mjs';
import { isClosed } from '../registers.mjs';
import { MAIN_REF } from '../rules/gitrules.mjs';
import { isMergeQuestion } from '../rules/questions.mjs';
import { gitSource } from '../source.mjs';
import { readTemplate } from '../startprompt.mjs';

export const STALE_MS = 10 * 60 * 1000;

function resolveCommit(root, ref) {
  const full = tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  return full === null ? null : full.trim();
}

/** Every answerable thing with its current fingerprint (used by the page and by /api/targets). */
export function buildTargets(repo) {
  const texts = sourceTexts(repo);
  const out = [];
  for (const [target, { question: q }] of texts.questions) {
    out.push({ kind: isMergeQuestion(q) ? 'merge' : 'question', target, fp: fingerprint(q.sourceText), applied: q.answer !== null });
  }
  for (const [target, { lot, text }] of texts.tests) {
    out.push({ kind: 'test', target, fp: fingerprint(text), applied: lot.header.po_test !== 'todo' });
  }
  for (const [target, { idea }] of texts.ideas) {
    const open = ['toStudy', 'proposed'].includes(idea.status?.kind);
    out.push({ kind: 'idea', target, fp: fingerprint(idea.sourceText), applied: !open });
  }
  for (const [target, item] of texts.items) out.push({ kind: item.kind, target, fp: fingerprint(item.sourceText), applied: isClosed(item) });
  return out;
}

function tryPlan(lots, lookup) {
  try {
    return { plan: planRepo(lots, lookup), planError: null };
  } catch (e) {
    return { plan: null, planError: e.message };
  }
}

/** Reads the whole state of `ref`. Never throws on bad content: problems are part of the snapshot. */
export function buildSnapshot(root, ref, meta) {
  const full = resolveCommit(root, ref);
  const base = { ref, readAt: meta.readAt, fetchOk: meta.fetchOk, fetchError: meta.fetchError, sha: full };
  if (!full) return { ...base, missing: true, commit: null, repo: null, problems: null, merged: new Map(), plan: null, targets: [], rawFiles: new Map() };
  const { problems, repo } = runCheck({ root, ref });
  const merged = new Map(mergedReport(root, repo).map((r) => [r.id, r]));
  const lookup = (lotId, taskId) => merged.get(lotId)?.tasks.find((t) => t.id === taskId)?.inMain ?? '-';
  const rawFiles = new Map();
  const source = gitSource(root, ref);
  for (const path of new Set(problems.items.filter((p) => p.level === 'ERROR').map((p) => p.file))) {
    const text = source.readFile(path);
    if (text !== null) rawFiles.set(path, text);
  }
  return {
    ...base, startTemplate: readTemplate(source, root), missing: false, commit: full.slice(0, 7), repo, problems, merged, targets: buildTargets(repo), rawFiles,
    byId: new Map(repo.lots.map((l) => [l.header.id, l])), ...tryPlan(repo.lots, lookup),
  };
}

/** Holds the current snapshot and re-reads it on refresh (git fetch, then rebuild if the ref moved). */
export function createStore({ root, ref, fetch = true }) {
  let snapshot = null;
  const refresh = () => {
    let fetchOk = true;
    let fetchError = '';
    if (fetch) {
      const r = gitResult(root, ['fetch', '--quiet', '--prune']);
      fetchOk = r.ok;
      fetchError = r.err;
    }
    const readAt = new Date();
    const sha = resolveCommit(root, ref);
    const key = `${sha}|${resolveCommit(root, MAIN_REF)}`;
    if (snapshot && snapshot.key === key && !snapshot.missing) {
      snapshot = { ...snapshot, readAt, fetchOk, fetchError };
    } else {
      snapshot = { ...buildSnapshot(root, ref, { readAt, fetchOk, fetchError }), key };
    }
    return snapshot;
  };
  refresh();
  return { get: () => snapshot, refresh, mainRef: MAIN_REF };
}
