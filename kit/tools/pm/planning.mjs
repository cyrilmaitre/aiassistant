// Planning: which dependencies are satisfied, dependency columns, ready / blocked lists.
import { isOpen } from './rules/questions.mjs';
import { parseRef } from './rules/refs.mjs';

const NO_PRIORITY = Number.POSITIVE_INFINITY;

export function isFinished(lot) {
  return lot.header.status === 'done' || lot.header.status === 'cancelled';
}

/** Sort key: priority, then index number, then id. */
export function compareLots(a, b) {
  const pa = a.header.priority === undefined ? NO_PRIORITY : Number(a.header.priority);
  const pb = b.header.priority === undefined ? NO_PRIORITY : Number(b.header.priority);
  if (pa !== pb) return pa < pb ? -1 : 1;
  const na = Number(/(\d+)$/.exec(a.header.id)?.[1] ?? 0);
  const nb = Number(/(\d+)$/.exec(b.header.id)?.[1] ?? 0);
  return na !== nb ? na - nb : String(a.header.id).localeCompare(String(b.header.id));
}

/** Is a strong dependency satisfied? A lot or fix: done. A task: [x] and in main ('yes' or '?'). */
export function dependencySatisfied(text, byId, inMain) {
  const ref = parseRef(text);
  const lot = ref ? byId.get(ref.lotId) : null;
  if (!lot) return false;
  if (!ref.taskId) return lot.header.status === 'done';
  const task = lot.tasks.find((t) => t.id === ref.taskId);
  return Boolean(task) && task.state === 'x' && ['yes', '?'].includes(inMain(ref.lotId, ref.taskId));
}

function strongDeps(lot) {
  return Array.isArray(lot.header.depends_on) ? lot.header.depends_on : [];
}

function throwOnCycle(active, byId) {
  const state = new Map();
  const stack = [];
  const visit = (lot) => {
    const id = lot.header.id;
    if (state.get(id) === 'open') throw new Error(`dependency cycle: ${[...stack.slice(stack.indexOf(id)), id].join(' -> ')}`);
    if (state.get(id) === 'done') return;
    state.set(id, 'open');
    stack.push(id);
    for (const text of strongDeps(lot)) {
      const target = byId.get(parseRef(text)?.lotId);
      if (target && active.includes(target)) visit(target);
    }
    stack.pop();
    state.set(id, 'done');
  };
  active.forEach(visit);
}

/** Column of each active lot: 1 + the highest column of its active dependencies (1 when none). */
function computeColumns(active, byId) {
  const columns = new Map();
  const columnOf = (lot) => {
    const id = lot.header.id;
    if (columns.has(id)) return columns.get(id);
    let max = 0;
    for (const text of strongDeps(lot)) {
      const target = byId.get(parseRef(text)?.lotId);
      if (target && active.includes(target)) max = Math.max(max, columnOf(target));
    }
    columns.set(id, max + 1);
    return max + 1;
  };
  active.forEach(columnOf);
  return columns;
}

function blockReasons(lot, byId, inMain) {
  const reasons = [];
  if (lot.header.status === 'on_hold') reasons.push({ kind: 'on_hold' });
  for (const text of strongDeps(lot)) {
    if (!dependencySatisfied(text, byId, inMain)) reasons.push({ kind: 'dependency', ref: text });
  }
  for (const task of lot.tasks.filter((t) => t.state === '!')) {
    reasons.push({ kind: 'blocked_task', task: task.id, text: task.info.blocked ?? '' });
  }
  return reasons;
}

/**
 * Computes the plan. Done and cancelled lots and fixes are left out of every list.
 * Returns { columns: [[lot]], ready, readyExcept: [{ lot, openQuestions }], blocked: [{ lot, reasons }], inProgress, order }.
 * Throws on a dependency cycle.
 */
export function planRepo(lots, inMain) {
  const byId = new Map(lots.map((l) => [l.header.id, l]));
  const active = lots.filter((l) => !isFinished(l));
  throwOnCycle(active, byId);
  const columnOf = computeColumns(active, byId);
  const sorted = [...active].sort((a, b) => columnOf.get(a.header.id) - columnOf.get(b.header.id) || compareLots(a, b));
  const width = Math.max(0, ...columnOf.values());
  const columns = Array.from({ length: width }, (_, i) => sorted.filter((l) => columnOf.get(l.header.id) === i + 1));
  const plan = { columns, columnOf, ready: [], readyExcept: [], blocked: [], inProgress: [], order: sorted };
  for (const lot of sorted) classify(lot, plan, byId, inMain);
  return plan;
}

function classify(lot, plan, byId, inMain) {
  const reasons = blockReasons(lot, byId, inMain);
  const openQuestions = lot.questions.filter(isOpen).length;
  if (lot.header.status === 'in_progress') plan.inProgress.push(lot);
  else if (reasons.length > 0) plan.blocked.push({ lot, reasons });
  else if (openQuestions === 0) plan.ready.push(lot);
  else plan.readyExcept.push({ lot, openQuestions });
}
