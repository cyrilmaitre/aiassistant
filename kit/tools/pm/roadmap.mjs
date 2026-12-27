// Text of <docs>/LOTS.md, generated from the lots (never edited by hand).
import { settings } from './config.mjs';
import { compareLots, isFinished, planRepo } from './planning.mjs';
import { vocab } from './vocab.mjs';

const cell = (text) => String(text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const WAITS_MAX = 80;

/** Cuts a long `waits` text (the full text stays in the lot). */
function shorten(text) {
  const t = String(text ?? '').trim();
  return t.length <= WAITS_MAX ? t : `${t.slice(0, WAITS_MAX).replace(/\s+\S*$/, '').trimEnd()} …`;
}

const statusText = (status) => vocab.ui.statusLabels[status] ?? status;

function waitsText(lot) {
  const strong = Array.isArray(lot.header.depends_on) ? lot.header.depends_on : [];
  const soft = (Array.isArray(lot.header.soft_depends_on) ? lot.header.soft_depends_on : []).map((d) => `${d} (${vocab.index.soft})`);
  return [...strong, ...soft, shorten(lot.header.waits)].filter((s) => s).join(', ');
}

function linkOf(lot) {
  const folder = lot.kind === 'fix' ? 'fixes' : 'lots';
  return `[${lot.header.id}](${folder}/${lot.fileName}.md)`;
}

function table(lots) {
  const [a, b, c, d] = vocab.index.columns;
  const out = [`| ${a} | ${b} | ${c} | ${d} |`, '|---|---|---|---|'];
  for (const lot of lots) {
    out.push(`| ${linkOf(lot)} | ${cell(lot.header.title)} | ${cell(waitsText(lot))} | ${cell(statusText(lot.header.status))} |`);
  }
  return out;
}

/** Lots of a type in roadmap order: finished ones first (by number), then the plan order. */
function roadmapOrder(lotsOfType, plan) {
  const finished = lotsOfType.filter(isFinished).sort(compareLots);
  const active = plan.order.filter((l) => lotsOfType.includes(l));
  return [...finished, ...active];
}

/** Generates the text of LOTS.md. `inMain(lotId, taskId)` answers 'yes' | '?' | 'no' | '-'. */
export function renderIndex(lots, inMain) {
  const plan = planRepo(lots, inMain);
  const out = [`# ${vocab.index.title}`, '', vocab.index.generated, ''];
  for (const [type, { title }] of Object.entries(settings.types)) {
    const ofType = lots.filter((l) => l.kind === 'lot' && l.header.type === type);
    if (ofType.length === 0) continue;
    out.push(`## ${title} (${type})`, '', ...table(roadmapOrder(ofType, plan)), '');
  }
  const openFixes = plan.order.filter((l) => l.kind === 'fix');
  if (openFixes.length > 0) out.push(`## ${vocab.index.openFixes}`, '', ...table(openFixes), '');
  return `${out.join('\n').replace(/\n+$/, '')}\n`;
}
