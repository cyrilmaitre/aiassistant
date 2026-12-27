// One tick of a slot (every 30 minutes): follow the session in progress, or take the next order that can start.
// The machine never decides what to do: it reads its own order file on origin/main and writes its own status file.
import { dependencySatisfied } from '../pm/planning.mjs';
import { isFix, isFrozen, TEXT_MAX } from '../pm/ongoing.mjs';
import { findSecrets } from '../pm/secrets.mjs';
import { vocab } from '../pm/vocab.mjs';

export const HEARTBEAT_HOURS = 6;
export const MAX_LAUNCHES = 2;
const HANDLED_KEPT = 30;
const LIMIT = /(usage|rate|session|weekly|5-hour) limit|limit reached|hit your [\w ]*limit|quota exceeded/i;
// The words of Claude Code when its sign-in is over, and when it warns that it soon will be.
const LOGIN = /invalid api key|authentication_error|not logged in|token (has )?expired|please run \/login/i;
const LOGIN_SOON = /sign-in can end/i;
const TAIL = 600;
/** The notes the PO reads. */
const WORDS = vocab.dispatch;

const minutes = (from, to) => (to - new Date(from)) / 60000;

/** Why an order cannot start yet, or null. The lots of the same order do not wait for each other. */
export function waitReason(order, repo, inMain) {
  const byId = new Map(repo.lots.map((l) => [l.header.id, l]));
  for (const id of order.lots) {
    const lot = byId.get(id);
    if (!lot) return `${id} (?)`;
    if (['on_hold', 'cancelled'].includes(lot.header.status)) return `${id} (${lot.header.status})`;
    const missing = (lot.header.depends_on ?? []).filter((d) => !order.lots.includes(d.split('#')[0]) && !dependencySatisfied(d, byId, inMain));
    if (missing.length > 0) return `${id} (${missing.join(', ')})`;
  }
  return null;
}

const allDone = (order, repo) => order.lots.every((id) => repo.lots.find((l) => l.header.id === id)?.header.status === 'done');

/** A note that `pm check` accepts: one line, short, nothing that looks like a secret. */
export function cleanNote(text) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
  return findSecrets(line).length > 0 ? WORDS.secret : line;
}

/** Publishes the status when it changed, or as a sign of life after HEARTBEAT_HOURS. Returns false when the push failed. */
async function publish(ctx, memory, info = '', detail = '') {
  const { sys, repo } = ctx;
  const { current } = memory;
  const content = {
    state: current ? 'running' : 'idle',
    info,
    detail: cleanNote(detail),
    manual: info === 'login' ? ['login'] : LOGIN_SOON.test(ctx.state.logText()) ? ['loginSoon'] : [],
    current: current ? { order: current.order, lots: current.lots, startedAt: current.startedAt } : null,
    handled: memory.handled.slice(-HANDLED_KEPT),
  };
  const last = memory.published;
  if (last && JSON.stringify(last.content) === JSON.stringify(content) && minutes(last.at, sys.now()) < HEARTBEAT_HOURS * 60) return true;
  const seenAt = sys.now().toISOString();
  const error = await repo.pushStatus({ seenAt, ...content });
  if (error) { ctx.out(`status not pushed: ${error}`); return false; }
  memory.published = { at: seenAt, content };
  ctx.state.save(memory);
  return true;
}

function finish(ctx, memory, order, result, note) {
  memory.handled.push({ order: order.order ?? order.id, lots: order.lots, result, at: ctx.sys.now().toISOString(), note: cleanNote(note) });
  memory.current = null;
  ctx.state.save(memory);
}

async function launch(ctx, memory, resume) {
  const { current } = memory;
  ctx.state.clearResult();
  current.launches += 1;
  const started = await ctx.startSession(ctx, current.lots, resume);
  Object.assign(current, { pid: started.pid, identity: started.identity, launchedAt: ctx.sys.now().toISOString() });
  ctx.state.save(memory);
}

/** The session in progress: still alive, finished, stopped by a usage limit, or dead. Returns what happened. */
async function follow(ctx, memory) {
  const { sys, state } = ctx;
  const { current } = memory;
  if (current.pid && sys.identity(current.pid) === current.identity) {
    await publish(ctx, memory);
    return 'running';
  }
  const result = state.result();
  if (result) {
    finish(ctx, memory, current, result.result, result.note);
    return 'finished';
  }
  // A usage limit or a sign-in that ended is not a failure of the lot: the same work goes on afterwards.
  const tail = current.pid ? state.logText().slice(-TAIL) : '';
  const paused = LOGIN.test(tail) ? 'login' : LIMIT.test(tail) ? 'limit' : null;
  if (paused) current.launches -= 1;
  else if (current.launches >= MAX_LAUNCHES) {
    finish(ctx, memory, current, 'blocked', WORDS.stopped);
    return 'finished';
  }
  await launch(ctx, memory, current.resume || current.launches > 0 || Boolean(paused));
  await publish(ctx, memory, paused ?? 'relaunched');
  return paused ?? 'relaunched';
}

/** Takes the first order that can start: published as taken, read again on main, then launched. */
async function takeNext(ctx, memory) {
  const { sys, repo } = ctx;
  const reasons = [];
  const frozen = isFrozen(repo.main());
  let info = '';
  for (const order of repo.orders()) {
    if (memory.handled.some((h) => h.order === order.id)) continue;
    const lots = repo.lots();
    if (allDone(order, lots)) { finish(ctx, memory, order, 'done', WORDS.alreadyDone); continue; }
    const reason = waitReason(order, lots, repo.inMain);
    if (reason) { reasons.push(reason); info ||= 'waiting'; continue; }
    if (frozen && !order.lots.every(isFix)) { reasons.push(order.lots.join(', ')); info = 'mainRed'; continue; }
    if (sys.freeMemGb() < ctx.minFreeMemGb) { info = 'memory'; break; }
    memory.current = { order: order.id, lots: order.lots, resume: order.resume, startedAt: sys.now().toISOString(), launches: 0, pid: null };
    // The PM session may have moved the order meanwhile: only an order still on main after our push is ours.
    const pushed = await publish(ctx, memory);
    if (!pushed || !repo.orders().some((o) => o.id === order.id)) {
      memory.current = null;
      ctx.state.save(memory);
      return pushed ? 'withdrawn' : 'push';
    }
    ctx.state.save(memory);
    await launch(ctx, memory, order.resume);
    return 'started';
  }
  await publish(ctx, memory, info, reasons.join(' ; '));
  return 'idle';
}

/** Runs one tick; returns busy, fetch, running, limit, login, relaunched, started, withdrawn, push or idle. */
export async function tick(ctx) {
  const { state, repo } = ctx;
  if (!state.acquireTick()) return 'busy';
  try {
    if (!repo.update()) return 'fetch';
    const memory = state.load(repo.status());
    if (memory.current) {
      const outcome = await follow(ctx, memory);
      if (outcome !== 'finished') return outcome;
    }
    return await takeNext(ctx, memory);
  } finally {
    state.releaseTick();
  }
}
