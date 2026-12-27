// The dependency graph: an SVG made on the server, columns from the plan.
import { compareLots } from '../planning.mjs';
import { parseRef } from '../rules/refs.mjs';
import { esc, lotUrl, page, plainTitle, statusLabel, t } from './layout.mjs';

const COL_W = 230;
const ROW_H = 74;
const NODE_W = 190;
const NODE_H = 52;
const MARGIN = 20;

/** Lots to draw, with their column (done and cancelled lots in column 0 only when `showDone`). */
function layout(snapshot, showDone) {
  const placed = new Map();
  const columns = snapshot.plan.columns.map((c) => c.filter((l) => !(l.kind === 'fix' && l.header.status === 'done')));
  columns.forEach((lots, i) => lots.forEach((lot, row) => placed.set(lot.header.id, { lot, col: showDone ? i + 1 : i, row })));
  if (showDone) {
    const finished = snapshot.repo.lots.filter((l) => l.kind === 'lot' && ['done', 'cancelled'].includes(l.header.status)).sort(compareLots);
    finished.forEach((lot, row) => placed.set(lot.header.id, { lot, col: 0, row }));
  }
  return placed;
}

const pos = (p) => ({ x: MARGIN + p.col * COL_W, y: MARGIN + p.row * ROW_H });

function edges(placed) {
  const out = [];
  for (const { lot, col, row } of placed.values()) {
    for (const [key, soft] of [['depends_on', false], ['soft_depends_on', true]]) {
      for (const text of Array.isArray(lot.header[key]) ? lot.header[key] : []) {
        const from = placed.get(parseRef(text)?.lotId);
        if (!from) continue;
        const a = pos(from);
        const b = pos({ col, row });
        const y1 = a.y + NODE_H / 2;
        const y2 = b.y + NODE_H / 2;
        const mid = (a.x + NODE_W + b.x) / 2;
        out.push(`<path class="edge${soft ? ' soft' : ''}" d="M${a.x + NODE_W},${y1} C${mid},${y1} ${mid},${y2} ${b.x},${y2}" marker-end="url(#arrow)"/>`);
      }
    }
  }
  return out;
}

function node(p) {
  const { x, y } = pos(p);
  const h = p.lot.header;
  const plain = plainTitle(h.title);
  const title = plain.length > 26 ? `${plain.slice(0, 25)}…` : plain;
  return `<a href="${lotUrl(h.id)}" class="node"><rect class="st-${esc(h.status)}" x="${x}" y="${y}" width="${NODE_W}" height="${NODE_H}" rx="6"/>
<text x="${x + 8}" y="${y + 20}" class="id">${esc(h.id)}</text><text x="${x + 8}" y="${y + 38}" class="ttl">${esc(title)}</text><title>${esc(plain)} (${esc(statusLabel(h.status))})</title></a>`;
}

export function renderGraph(snapshot, { showDone = false, options = {}, now = new Date() } = {}) {
  const toggle = `<p><a href="/graph${showDone ? '' : '?done=1'}">${showDone ? t('hideDone') : t('showDone')}</a></p>`;
  if (!snapshot.plan) {
    const message = snapshot.missing ? t('bannerMissingRef') : snapshot.planError;
    return page({ title: t('navGraph'), body: `<h1>${t('navGraph')}</h1><p class="error">${esc(message ?? '')}</p>`, snapshot, options, now });
  }
  const placed = layout(snapshot, showDone);
  const cols = Math.max(1, ...[...placed.values()].map((p) => p.col + 1));
  const rows = Math.max(1, ...[...placed.values()].map((p) => p.row + 1));
  const width = MARGIN * 2 + cols * COL_W;
  const height = MARGIN * 2 + rows * ROW_H;
  const svg = `<svg id="graph" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="arrowhead"/></marker></defs>
${edges(placed).join('\n')}\n${[...placed.values()].map(node).join('\n')}</svg>`;
  const body = `<h1>${t('navGraph')}</h1><p>${t('graphHelp')}</p>${toggle}<div class="graph-wrap">${svg}</div>`;
  return page({ title: t('navGraph'), body, snapshot, options, now });
}
