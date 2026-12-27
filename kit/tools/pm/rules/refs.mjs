// References to lots and tasks: `app-05`, `app-05#T3`.

const REF = /^([a-z]+-\d{2,})(?:#([TF]\d+))?$/;

export function parseRef(text) {
  const m = REF.exec(text);
  return m ? { lotId: m[1], taskId: m[2] ?? null } : null;
}

/** Lookup tables over the new-format lots. */
export function indexLots(lots) {
  const byId = new Map();
  for (const lot of lots) {
    if (typeof lot.header.id === 'string') byId.set(lot.header.id, lot);
  }
  return byId;
}

/**
 * Checks that a reference points to an existing lot (and task).
 * Returns an error message, or null when it resolves.
 */
export function resolveRef(text, byId) {
  const ref = parseRef(text);
  if (!ref) return `malformed reference: ${text} (expected app-05 or app-05#T3)`;
  const lot = byId.get(ref.lotId);
  if (!lot) return `reference to an unknown lot: ${text}`;
  if (ref.taskId && !lot.tasks.some((t) => t.id === ref.taskId)) return `reference to an unknown task: ${text}`;
  return null;
}
