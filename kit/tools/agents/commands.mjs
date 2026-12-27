// The commands of tools/agents.mjs. Each takes a context { root, home, sys, state, socket,
// config, args, flags, values, out } and returns the exit code.
import { mkdirSync } from 'node:fs';
import { MAIN_REF, settings } from '../pm/config.mjs';
import { loadRepo } from '../pm/load.mjs';
import { makeSource } from '../pm/source.mjs';
import { readResumeTemplate, readTemplate, renderResumePrompt, renderStartPrompt, workPlace } from '../pm/startprompt.mjs';
import { fill, vocab } from '../pm/vocab.mjs';
import { cleanSession } from './cleanup.mjs';
import { agentOf, AgentsError } from './config.mjs';
import { clean as cleanData } from './dataFolder.mjs';
import { acquireMergeLock, readLock, releaseMergeLock, sessionName } from './state.mjs';
import { agentCommand, attachArgs, listArgs, newSessionCommands, parseList, runSteps } from './tmux.mjs';

const PASTE_DELAY_MS = 5000;
const say = (key, vars = {}) => fill(vocab.agents[key], vars);

function tmuxSessions(ctx) {
  const r = ctx.sys.run('tmux', listArgs(ctx.socket));
  return r.status === 0 ? parseList(r.stdout) : new Map();
}

/** The lots named on the command line, read from the working tree of the repository. */
function lotsOf(root, ids) {
  const all = loadRepo(makeSource(root, null)).lots;
  const lots = ids.map((id) => all.find((l) => l.header.id === id));
  const unknown = ids.filter((id, i) => !lots[i]);
  if (unknown.length > 0) throw new AgentsError(`unknown lot or fix: ${unknown.join(', ')}`);
  return lots;
}

function promptFor(root, lots, { agentName, agents, resume }) {
  const source = makeSource(root, null);
  const template = readTemplate(source, root);
  const options = { agent: agentName, agents };
  return resume
    ? renderResumePrompt(readResumeTemplate(source, root), template, lots, options)
    : renderStartPrompt(template, lots, options);
}

/** `agents new <id> [<id>…] <agent> [--resume]`: a tmux session that runs the agent. */
export async function newSession(ctx) {
  if (ctx.args.length < 2) throw new AgentsError('usage: agents new <id> [<id>…] <agent> [--resume]');
  const agentName = ctx.args.at(-1);
  const agent = agentOf(ctx.config, agentName);
  const ids = ctx.args.slice(0, -1);
  const lots = lotsOf(ctx.root, ids);
  const place = workPlace(lots);
  const name = sessionName(place.ids);
  if (tmuxSessions(ctx).has(name) || ctx.state.session(name)) throw new AgentsError(`session ${name} already exists: agents open ${ids[0]}`);
  const prompt = promptFor(ctx.root, lots, { agentName, agents: ctx.config, resume: ctx.flags.has('resume') });
  const logs = ctx.state.logsOf(name);
  mkdirSync(logs, { recursive: true });
  const steps = newSessionCommands({
    socket: ctx.socket, name, cwd: ctx.root, prompt,
    env: { AIASSISTANT_SESSION: name, AIASSISTANT_LOGS: logs },
    command: agentCommand(agent, prompt, { name, inhibit: ctx.sys.hasCommand('systemd-inhibit') }),
    scope: ctx.sys.hasCommand('systemd-run'),
    paste: agent.prompt === 'paste' ? { delayMs: ctx.pasteDelayMs ?? PASTE_DELAY_MS } : null,
  });
  const done = await runSteps(ctx.sys, steps);
  if (!done.ok) throw new AgentsError(`tmux failed (${done.step.cmd} ${done.step.args.slice(0, 4).join(' ')}…): ${done.stderr}`);
  const startedAt = ctx.sys.now().toISOString();
  ctx.state.saveSession({ name, ids: place.ids, agent: agentName, branch: place.branch, worktree: place.worktree, startedAt, state: 'running', resume: ctx.flags.has('resume') });
  ctx.state.journal('start', name, `agent=${agentName} lots=${place.ids.join(',')}${ctx.flags.has('resume') ? ' resume' : ''}`, ctx.sys.now());
  ctx.out(`session ${name} started (${agentName}); agents open ${ids[0]} to write to it`);
  return 0;
}

/** `agents open <id>`: attaches the terminal to the session (the PO writes as in any terminal). */
export function openSession(ctx) {
  const name = sessionName([ctx.args[0] ?? '']);
  if (!tmuxSessions(ctx).has(name)) throw new AgentsError(`no session ${name}`);
  return ctx.sys.run('tmux', attachArgs(ctx.socket, name), { stdio: 'inherit' }).status;
}

/** `agents done <id> [--note <text>]`: the agent's "done" signal, written at the very end of its work. */
export function doneSignal(ctx) {
  const name = ctx.args[0] ? sessionName([ctx.args[0]]) : ctx.env.AIASSISTANT_SESSION;
  if (!name) throw new AgentsError('usage: agents done <id> [--note <text>]');
  ctx.state.markDone(name, ctx.values.note ?? '', ctx.sys.now());
  ctx.state.journal('done', name, ctx.values.note ?? '', ctx.sys.now());
  ctx.out(`done signal written for ${name}: agents cleans the session`);
  return 0;
}

/** Cleans every session that signalled "done" (or only `ids[0]`); prints one line each. */
export function cleanDone(ctx, onlyId = null) {
  const panes = tmuxSessions(ctx);
  const results = [];
  for (const record of ctx.state.sessions()) {
    if (onlyId && record.name !== sessionName([onlyId])) continue;
    if (!ctx.state.doneSignal(record.name) || record.state === 'look') continue;
    const r = cleanSession(ctx.sys, ctx.state, record, { root: ctx.root, socket: ctx.socket, panePids: panes.get(record.name)?.panePids ?? [] });
    results.push(r);
    ctx.out(r.cleaned ? `${record.name}: cleaned, ${Math.round(r.freed / 1048576)} MiB freed` : say('cleanedLook', { name: record.name, reasons: r.reasons.join('; ') }));
  }
  for (const path of cleanData({ data: ctx.data, now: ctx.sys.now() }).removed) ctx.out(`data older than ${settings.keepDataDays} days deleted: ${path}`);
  return results;
}

export function clean(ctx) {
  const results = cleanDone(ctx, ctx.args[0] ?? null);
  if (results.length === 0) ctx.out('nothing to clean (no session signalled done)');
  return results.every((r) => r.cleaned) ? 0 : 1;
}

function stateLabel(record, tmux) {
  if (record.state === 'look') return say('look');
  if (!tmux) return say('gone');
  return tmux.dead ? say('stopped') : say('running');
}

function since(from, now) {
  const minutes = Math.max(0, Math.round((now - from) / 60000));
  return minutes < 120 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
}

/** `agents` (or `agents list`): cleans the finished sessions, then lists the others with the free space. */
export function list(ctx) {
  cleanDone(ctx);
  const panes = tmuxSessions(ctx);
  const records = ctx.state.sessions();
  const now = ctx.sys.now();
  const rows = records.map((r) => [r.name, r.ids.join(','), r.agent, since(new Date(r.startedAt), now), stateLabel(r, panes.get(r.name))]);
  for (const name of panes.keys()) if (!records.some((r) => r.name === name)) rows.push([name, '-', '-', since(panes.get(name).created, now), say('unknown')]);
  ctx.out(rows.length === 0 ? say('none') : rows.map((r) => r.join('  ')).join('\n'));
  const look = rows.filter((r) => r[4].includes(say('look'))).length;
  const lock = readLock(ctx.state);
  const free = (ctx.sys.freeBytes(ctx.home) / 1073741824).toFixed(1);
  ctx.out(`${say('footer', { free, look })}${lock ? say('mergeRunning', { owner: lock.owner }) : ''}`);
  return 0;
}

/** `agents lock <id>` / `agents unlock <id>`: the merge lock, around the merge steps of the orchestrator skill. */
export function lock(ctx) {
  if (!ctx.args[0]) throw new AgentsError('usage: agents lock <id>');
  acquireMergeLock(ctx.state, sessionName([ctx.args[0]]), ctx.sys.now());
  ctx.out(`merge lock taken: merge the branch already checked up to date with ${MAIN_REF}, push, then agents unlock ${ctx.args[0]}`);
  return 0;
}

export function unlock(ctx) {
  if (!ctx.args[0]) throw new AgentsError('usage: agents unlock <id>');
  releaseMergeLock(ctx.state, sessionName([ctx.args[0]]));
  ctx.out('merge lock released');
  return 0;
}

export const COMMANDS = { list, new: newSession, open: openSession, done: doneSignal, clean, lock, unlock };
