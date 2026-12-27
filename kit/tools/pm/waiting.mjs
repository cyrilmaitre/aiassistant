// What waits for the PO: open questions, merge requests, tests to do, proposed entries and ideas. Used by the home page
// and by the mails.
import { fingerprint } from './answers-format.mjs';
import { isOpen, isMergeQuestion } from './rules/questions.mjs';
import { allItems, isProposed } from './registers.mjs';
import { vocab } from './vocab.mjs';

/** The lots that are not closed, the ones in progress first. */
export function waitingLots(repo) {
  const rank = (l) => (l.header.status === 'in_progress' ? 0 : 1);
  return repo.lots.filter((l) => !['done', 'cancelled'].includes(l.header.status)).sort((a, b) => rank(a) - rank(b));
}

/**
 * The lots and fixes the PO can really try: `po_test: todo` and `done`,
 * or `in_progress` with at least one merge report in <docs>/<reports>/. Newest merge first: the
 * date of the latest report naming the lot, falling back to the `done` date of its file (lots
 * merged before the reports existed have none).
 */
export function poTestLots(repo) {
  const mergeDate = new Map();
  for (const r of repo.reports ?? []) {
    if (!r.date) continue;
    for (const id of r.ids) if (!mergeDate.has(id)) mergeDate.set(id, r.date); // reports are newest first
  }
  const mergedAt = (l) => mergeDate.get(l.header.id) ?? (typeof l.header.done === 'string' ? l.header.done : '');
  return repo.lots
    .filter((l) => l.header.po_test === 'todo' && (l.header.status === 'done' || (l.header.status === 'in_progress' && mergeDate.has(l.header.id))))
    .sort((a, b) => mergedAt(b).localeCompare(mergedAt(a)) || a.header.id.localeCompare(b.header.id));
}

const OPTION = /^\s*[-*]\s+\*\*([A-H])\*\*\s*:\s*(.+?)\s*$/;
const same = (texts) => texts.map((text) => ({ label: text, text }));

/** The options `- **A** : …` of a question; without any, one choice: OK for the recommendation. */
function questionChoices(q) {
  const lines = q.context.split('\n');
  const found = lines.map((l) => OPTION.exec(l)).filter(Boolean);
  const inOrder = found.length > 1 && found.every((m, i) => m[1] === 'ABCDEFGH'[i]);
  if (!inOrder) return { choices: same([vocab.ui.okRecommendation]), context: q.context, best: null };
  const best = /^[^:]+:\s*\**([A-H])\b/.exec(q.recommendation)?.[1] ?? null;
  return { choices: found.map((m) => ({ label: m[2], text: `${m[1]} : ${m[2]}` })), context: lines.filter((l) => !OPTION.test(l)).join('\n').trim(), best };
}

/** Everything that waits, the most important first: a near due date (its own, or the one of its project), then the work it blocks. */
export function waitingEntries(repo) {
  const dueOf = new Map((repo.registers?.project ?? []).map((p) => [p.id, p.due]));
  const out = [];
  for (const lot of waitingLots(repo)) {
    const { id, status, project = null, priority = 999 } = lot.header;
    for (const q of lot.questions.filter(isOpen)) {
      const merge = isMergeQuestion(q);
      const { choices, context, best } = merge ? { choices: same([vocab.ui.mergeGo, vocab.ui.mergeNotYet]), context: q.context, best: null } : questionChoices(q);
      out.push({ kind: merge ? 'merge' : 'question', target: `${id}#${q.id}`, fp: fingerprint(q.sourceText), title: q.title, context, note: q.recommendation, choices, best, project, due: dueOf.get(project) ?? null, rank: (status === 'in_progress' ? 0 : 3) + (merge ? 1 : 0), priority: Number(priority) });
    }
  }
  for (const item of allItems(repo.registers).filter(isProposed)) {
    out.push({ kind: item.kind, target: item.id, fp: fingerprint(item.sourceText), title: item.title, context: item.text, note: '', choices: same(vocab.registers.choices.proposed), best: null, project: item.project, due: item.due ?? dueOf.get(item.project) ?? null, rank: 2 });
  }
  for (const lot of poTestLots(repo)) {
    const text = lot.sections.find((s) => s.key === 'poTry')?.text;
    if (text === undefined) continue;
    out.push({ kind: 'test', target: lot.header.id, fp: fingerprint(text), title: lot.header.title, context: text, note: '', choices: same(vocab.ui.testChoices), best: null, project: lot.header.project ?? null, due: dueOf.get(lot.header.project) ?? null, rank: 5 });
  }
  for (const idea of repo.ideaFiles.flatMap((f) => f.ideas).filter((i) => i.status?.kind === 'proposed')) {
    out.push({ kind: 'idea', target: String(idea.number), fp: fingerprint(idea.sourceText), title: idea.title, context: idea.text, note: '', choices: same(vocab.answers.ideaActions), best: null, project: null, due: null, rank: 6 });
  }
  return out;
}

/** The order of a mail. `today`: YYYY-MM-DD; a due date counts first when it is past or in the next 14 days. */
export function byImportance(entries, today) {
  const limit = new Date(Date.parse(today) + 14 * 86400000).toISOString().slice(0, 10);
  const near = (e) => (e.due !== null && e.due <= limit ? e.due : '9999');
  return entries.map((e, i) => [e, i]).sort(([a, i], [b, j]) => near(a).localeCompare(near(b)) || a.rank - b.rank || (a.priority ?? 999) - (b.priority ?? 999) || i - j).map(([e]) => e);
}
