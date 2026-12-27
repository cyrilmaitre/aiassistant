// The mail that asks the PO: a few numbered entries with lettered choices, each choice a link that opens a ready reply.
import { escapeHtml, renderMarkdown } from '../pm/web/markdown.mjs';
import { titleOf } from '../pm/cards.mjs';
import { settings } from '../pm/config.mjs';
import { isDue } from '../pm/processes.mjs';
import { isClosed, isLate, isProposed } from '../pm/registers.mjs';
import { byImportance, waitingEntries } from '../pm/waiting.mjs';
import { fill, vocab } from '../pm/vocab.mjs';

const words = vocab.mail;
const LETTERS = 'ABCDEFGH';

/** Picks and numbers the entries. `only`: targets chosen by the agent, in its order ("app-05#Q3", "A12"). Returns { entries, left }. */
export function pickEntries(repo, { max, project = null, only = null, today }) {
  const all = byImportance(waitingEntries(repo).filter((e) => !project || e.project === project), today);
  const unknown = (only ?? []).filter((id) => !all.some((e) => e.target === id));
  const wanted = only ? only.map((id) => all.find((e) => e.target === id)).filter(Boolean) : all;
  const entries = wanted.slice(0, max).map((e, i) => ({ ...e, n: i + 1, choices: e.choices.map((c, k) => ({ ...c, letter: LETTERS[k] })) }));
  return { entries, left: all.length - entries.length, unknown };
}

/** What to know, without an answer: late actions, high risks, answers ready to send, processes to do. */
export function newsOf(repo, today, project = null) {
  const { action = [], risk = [], request = [] } = repo.registers ?? {};
  const mine = (items) => items.filter((i) => !project || i.project === project);
  const processes = (repo.cards ?? []).filter((c) => isDue(c, today) && (!project || (c.data.projects ?? []).includes(project)))
    .map((c) => `${words.news.process} : ${titleOf(c)}${c.data.next ? ` (${c.data.next})` : ''}`);
  return [...[
    ...mine(action).filter((a) => isLate(a, today)).map((a) => ['late', a]),
    ...mine(risk).filter((r) => r.level === 'high' && !isClosed(r) && !isProposed(r)).map((r) => ['risk', r]),
    ...mine(request).filter((r) => r.status === 'draftReady').map((r) => ['draft', r]),
  ].map(([kind, i]) => `${words.news[kind]} : ${i.id} ${i.title}${i.owner ? ` (${i.owner}${i.due ? `, ${i.due}` : ''})` : ''}`), ...processes];
}

const esc = escapeHtml;
/** Links to files of the repository lead nowhere from a mail: their text stays. */
const md = (text) => renderMarkdown(text.replace(/\[([^\]]+)\]\((?!https?:\/\/)[^)]*\)/g, '$1'));
const mailto = (me, id, body) => `mailto:${encodeURIComponent(me).replace('%40', '@')}?subject=${encodeURIComponent(`${settings.mail.orders} : ${id}`)}&body=${encodeURIComponent(body)}`;
const button = (href, text, strong) => `<a href="${esc(href)}" style="display:inline-block;margin:4px 6px 4px 0;padding:8px 12px;border:1px solid #2b5fd9;border-radius:6px;text-decoration:none;${strong ? 'background:#2b5fd9;color:#ffffff' : 'color:#2b5fd9'}">${esc(text)}</a>`;
export const wrap = (inner) => `<div style="font:15px/1.45 sans-serif;color:#1d2330">${inner}</div>`;

function entryHtml(e, me, id) {
  const where = [e.target, e.project, e.due].filter(Boolean).map(esc).join(' · ');
  const choices = e.choices.map((c) => `<li><b>${c.letter}</b>. ${esc(c.label)}${c.letter === e.best ? ` <b>(${words.recommended})</b>` : ''}</li>`).join('');
  return `<div style="margin:18px 0;padding:8px 14px;border-left:4px solid #2b5fd9"><b>${e.n}. ${esc(e.title)}</b><br><small style="color:#666677">${esc(words.kinds[e.kind] ?? e.kind)} · ${where}</small>
${md(e.context)}${e.note ? md(e.note) : ''}<ul style="list-style:none;padding:0">${choices}</ul>
${e.choices.map((c) => button(mailto(me, id, `${e.n} ${c.letter}`), `${e.n} ${c.letter}`, c.letter === e.best)).join('')}${button(mailto(me, id, `${e.n} : `), words.otherAnswer, false)}</div>`;
}

/** { subject, html } of a digest. `id`: "d-1a2b3c", found again in the subject of the reply. */
export function renderDigest({ id, entries, left, news }, me) {
  const parts = [
    `<p style="color:#666677">${esc(words.marker)}</p>`,
    entries.length > 0 ? `<p>${esc(words.howTo)}</p>${entries.map((e) => entryHtml(e, me, id)).join('')}` : `<p>${esc(words.nothing)}</p>`,
    left > 0 ? `<p><b>${esc(fill(words.left, { n: left }))}</b></p>` : '',
    news.length > 0 ? `<h3>${esc(words.newsTitle)}</h3><ul>${news.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '',
  ];
  return { subject: `[${settings.project}] ${fill(words.subject, { n: entries.length })} · ${id}`, html: wrap(parts.join('\n')) };
}
