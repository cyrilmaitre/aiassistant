// `pm list <person|team|app|process|site|trip>` and `pm card <name>`: the cards, for the agents (the page shows the same).
import { backLinks, isStale, personOf, selectCards, titleOf } from './cards.mjs';
import { loadRepo } from './load.mjs';
import { localDate } from './numbering.mjs';
import { PmError } from './pmerror.mjs';
import { isDue, processOf } from './processes.mjs';
import { allItems, isClosed } from './registers.mjs';
import { makeSource } from './source.mjs';
import { vocab } from './vocab.mjs';

const words = vocab.cards;

export function listCards({ root, ref, args, flags, values, out }) {
  const [kind, ...query] = args;
  const today = localDate();
  const cards = selectCards(loadRepo(makeSource(root, ref)).cards, { kind, query: query.join(' '), project: values.project, stale: flags.has('stale'), today })
    .filter((c) => !flags.has('late') || isDue(c, today));
  const more = (c) => (c.kind === 'process' ? ` [${[processOf(c).mode, c.data.next, isDue(c, today) && 'to do'].filter(Boolean).join(', ')}]` : c.kind === 'trip' ? ` [${c.data.site}, ${c.data.start} - ${c.data.end}, ${c.data.status}]` : '');
  for (const c of cards) out(`${c.name} — ${titleOf(c)}${c.data.role ?? c.data.summary ? ` (${c.data.role ?? c.data.summary})` : ''}${more(c)}${isStale(c, today) ? ` ! ${c.data.checked}` : ''}`);
  out(`${cards.length} ${kind}(s)`);
  return 0;
}

/** Prints a card, then what names it and, for a person, the open entries of the follow-up. */
export function cardCommand({ root, ref, args, out }) {
  const { cards, registers } = loadRepo(makeSource(root, ref));
  const found = cards.filter((c) => c.name === args[0]);
  if (found.length === 0) throw new PmError(`unknown card: ${args[0] ?? '(none)'} (see \`pm list person\`, \`team\`, \`app\`, \`process\`, \`site\` or \`trip\`)`);
  for (const card of found) {
    out(`# ${card.path}\n${card.sourceText.trimEnd()}\n`);
    for (const [key, from] of backLinks(cards, card.kind, card.name)) out(`${words.back[key]} : ${from.map((c) => `${titleOf(c)} (${c.name})`).join(', ')}`);
    if (card.kind !== 'person') continue;
    for (const i of allItems(registers)) if (!isClosed(i) && personOf(cards, i.owner) === card) out(`${i.id} — ${i.title}${i.due ? ` (${i.due})` : ''}`);
  }
  return 0;
}
