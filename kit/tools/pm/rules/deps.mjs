// Rules on dependencies between lots: existence and no cycle.
import { parseRef, resolveRef } from './refs.mjs';

const DEPENDENCY_KEYS = ['depends_on', 'soft_depends_on'];

function checkTargets(lot, byId, problems) {
  for (const key of DEPENDENCY_KEYS) {
    const list = lot.header[key];
    if (!Array.isArray(list)) continue;
    for (const text of list) {
      const message = resolveRef(text, byId);
      if (message) problems.error(lot.path, lot.headerLines[key], `${key}: ${message}`);
    }
  }
}

/** Lot id -> ids of the lots it depends on (strong and soft, task references reduced to their lot). */
function buildGraph(lots) {
  const graph = new Map();
  for (const lot of lots) {
    const targets = new Set();
    for (const key of DEPENDENCY_KEYS) {
      for (const text of Array.isArray(lot.header[key]) ? lot.header[key] : []) {
        const ref = parseRef(text);
        if (ref) targets.add(ref.lotId);
      }
    }
    graph.set(lot.header.id, [...targets]);
  }
  return graph;
}

function findCycle(graph) {
  const state = new Map();
  const stack = [];
  const visit = (id) => {
    state.set(id, 'open');
    stack.push(id);
    for (const next of graph.get(id) ?? []) {
      if (!graph.has(next)) continue;
      if (state.get(next) === 'open') return [...stack.slice(stack.indexOf(next)), next];
      if (!state.has(next)) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  };
  for (const id of graph.keys()) {
    if (!state.has(id)) {
      const found = visit(id);
      if (found) return found;
    }
  }
  return null;
}

/** Rules on dependencies of all lots. */
export function checkDependencies(lots, byId, problems) {
  for (const lot of lots) checkTargets(lot, byId, problems);
  const cycle = findCycle(buildGraph(lots.filter((l) => typeof l.header.id === 'string')));
  if (cycle) {
    const lot = byId.get(cycle[0]);
    problems.error(lot.path, lot.headerLines.depends_on ?? lot.headerLines.soft_depends_on ?? 1, `dependency cycle: ${cycle.join(' -> ')}`);
  }
}
