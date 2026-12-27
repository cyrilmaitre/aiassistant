// The page listing every idea, grouped by status.
import { vocab } from '../vocab.mjs';
import { esc, inlineMd, lotUrl, md, page, t } from './layout.mjs';

const GROUPS = [['proposed', false], ['toStudy', false], ['retained', false], ['dismissed', true], ['done', true]];

/** All ideas of the repository, in file order. */
export const allIdeas = (snapshot) => (snapshot.repo?.ideaFiles ?? []).flatMap((f) => f.ideas);

function statusSuffix(snapshot, idea) {
  const target = idea.status?.target;
  if (!target) return '';
  const link = snapshot.byId?.has(target) ? `<a href="${lotUrl(target)}">${esc(target)}</a>` : esc(target);
  return ` → ${link}`;
}

function ideaItem(snapshot, idea) {
  return `<li id="idea-${idea.number}"><strong>#${idea.number}</strong> ${inlineMd(idea.title)} <small>${esc(idea.date ?? '')}${statusSuffix(snapshot, idea)}</small>
${md(snapshot, idea.text)}</li>`;
}

function group(snapshot, ideas, [kind, folded]) {
  const items = ideas.filter((i) => i.status?.kind === kind);
  const label = `${esc(vocab.ideaStatuses[kind])} (${items.length})`;
  const list = items.length === 0 ? `<p class="none">${t('none')}</p>` : `<ul class="ideas">${items.map((i) => ideaItem(snapshot, i)).join('')}</ul>`;
  const inner = folded ? `<details><summary>${label}</summary>${list}</details>` : `<h2>${label}</h2>${list}`;
  return `<section id="ideas-${kind}">${inner}</section>`;
}

export function renderIdeas(snapshot, { options = {}, now = new Date() } = {}) {
  const ideas = allIdeas(snapshot);
  const body = `<h1>${t('ideasTitle')} (${ideas.length})</h1>${GROUPS.map((g) => group(snapshot, ideas, g)).join('')}`;
  return page({ title: t('ideasTitle'), body, snapshot, options, now });
}
