// `status`: every slot in one table, for the PM session. The PO page shows the same facts (tools/pm/web/machines.mjs).
import { isFrozen, pendingOrders, slotNames } from '../pm/ongoing.mjs';

export const OFFLINE_HOURS = 12;

export const hoursSince = (at, now) => (now - new Date(at)) / 3600000;
const age = (hours) => (hours < 1 ? `${Math.round(hours * 60)} min` : `${Math.round(hours)} h`);

/** The facts of a slot: { slot, status, hours, offline, current, waiting, handled }; `status` is null when it was never seen. */
export function slotFacts(ongoing, slot, now) {
  const status = ongoing.status.find((f) => f.slot === slot)?.data ?? null;
  const hours = status ? hoursSince(status.seenAt, now) : null;
  const current = status?.current ?? null;
  return {
    slot, status, hours, offline: hours !== null && hours > OFFLINE_HOURS, current,
    waiting: pendingOrders(ongoing, slot).filter((o) => o.id !== current?.order), handled: (status?.handled ?? []).slice(-3).reverse(),
  };
}

function slotLines(facts) {
  const { slot, status, current, waiting, handled } = facts;
  const life = status ? `${facts.offline ? 'OFFLINE' : status.state}, seen ${age(facts.hours)} ago` : 'never seen';
  return [
    `${slot}: ${life}${status?.info ? ` (${status.info}${status.detail ? `: ${status.detail}` : ''})` : ''}${status?.manual.length ? ` BY HAND: ${status.manual.join(', ')}` : ''}`,
    ...(current ? [`  running  ${current.lots.join(', ')} since ${current.startedAt}`] : []),
    ...waiting.map((o) => `  waiting  ${o.lots.join(', ')}${o.resume ? ' (resume)' : ''}`),
    ...handled.map((h) => `  ${h.result.padEnd(9)}${h.lots.join(', ')} ${h.at} ${h.note}`),
  ];
}

export function overview(ongoing, machines, now) {
  const main = ongoing.main?.data;
  const first = main ? `main: ${main.result} (${main.sha}, ${main.at}${main.reds ? `, ${main.reds} red in a row` : ''})${isFrozen(main) ? ' FROZEN: fixes only' : ''}${main.failed.map((f) => `\n  red      ${f}`).join('')}` : 'main: no review published yet';
  const manual = (ongoing.manual?.data?.tasks ?? []).map((x) => `by hand on ${x.machine}: ${x.text} (${x.since})`);
  return [first, ...manual, ...slotNames(ongoing, machines).flatMap((slot) => slotLines(slotFacts(ongoing, slot, now)))].join('\n');
}
