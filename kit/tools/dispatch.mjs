#!/usr/bin/env node
// Starts the sessions of the machines from the orders in git. A slot is <machine>-<agent>-<index>, e.g. desk-claude-1. Usage:
//   node tools/dispatch.mjs status                           every slot: alive, running, waiting, last results (after `pm sync`)
//   node tools/dispatch.mjs install <machine> | <slot>       the folders and the timer of the sessions allowed on this machine
//   node tools/dispatch.mjs remove <slot>                    stops the timer of a slot
//   node tools/dispatch.mjs tick <slot>                      one look at the orders (run by the timer, from the folder of the slot)
//   node tools/dispatch.mjs report <green|red> ["<what is red>"…]   publishes the state of the main branch after a full check (PM folder)
//   node tools/dispatch.mjs done <slot> <done|questions|blocked> "<note>"   the last act of a session
// Orders: <docs>/ongoing/orders/<slot>.json (skill `dispatch`). State: ~/.local/state/aiassistant/<project>/dispatch/<slot> (AIASSISTANT_DISPATCH_STATE).
import { join } from 'node:path';
import { AgentsError } from './agents/config.mjs';
import { DispatchError } from './dispatch/error.mjs';
import { install, remove } from './dispatch/install.mjs';
import { publishMain } from './dispatch/mainFile.mjs';
import { overview } from './dispatch/overview.mjs';
import { makeRepo } from './dispatch/repo.mjs';
import { sessionPmFolder, startSession } from './dispatch/session.mjs';
import { makeState, stateRoot } from './dispatch/state.mjs';
import { realSystem as sys } from './dispatch/system.mjs';
import { tick } from './dispatch/tick.mjs';
import { DOCS, settings } from './pm/config.mjs';
import { readMachines } from './pm/machines.mjs';
import { AGENTS, allowedSlots, parseSlot, readOngoing, RESULTS } from './pm/ongoing.mjs';
import { PmError } from './pm/pmerror.mjs';
import { repoDir } from './pm/root.mjs';
import { worktreeSource } from './pm/source.mjs';

const source = () => worktreeSource(process.cwd());
const out = (line) => console.log(line);

function slotContext(slot) {
  const parsed = parseSlot(slot);
  if (!parsed) throw new DispatchError(`a slot is <machine>-<agent>-<index>, e.g. desk-claude-1 (agents: ${AGENTS.join(', ')}): ${slot ?? 'missing'}`);
  const { agent, index } = parsed;
  const root = `${repoDir()}-pm-run-${agent}-${index}`;
  return { slot, agent, root, sessionFolder: `${repoDir()}-${sessionPmFolder(agent, index)}`, state: makeState(join(stateRoot(), slot), sys), sys, out, cwd: process.cwd() };
}

const COMMANDS = {
  status: () => { out(overview(readOngoing(source()), readMachines(source()), sys.now())); return 0; },
  /** Only the sessions of <docs>/machines/<machine>.md: all of them, or the one named. */
  install([name]) {
    const allowed = allowedSlots(readMachines(source()));
    const slots = allowed.filter((s) => s === name || parseSlot(s).machine === name);
    if (slots.length === 0) throw new DispatchError(`${name ?? 'missing name'}: not in the "sessions" of ${DOCS}/machines/ (allowed: ${allowed.join(', ') || 'none'})`);
    slots.forEach((slot) => install(slotContext(slot)));
    return 0;
  },
  remove: ([slot]) => remove(slotContext(slot)),
  async tick([slot]) {
    const ctx = slotContext(slot);
    out(`${slot}: ${await tick({ ...ctx, repo: makeRepo(ctx.root, slot), startSession, minFreeMemGb: settings.minFreeMemGb })}`);
    return 0;
  },
  /** Two red reports in a row and the slots take fixes only, until a green one. Run by a CI job, a review agent or a person. */
  report([result, ...failed]) {
    const next = publishMain(process.cwd(), result, failed, sys.now());
    out(`${next.result} at ${next.sha}${next.reds > 0 ? `, ${next.reds} red in a row` : ''}`);
    return 0;
  },
  done([slot, result, note = '']) {
    if (!RESULTS.includes(result)) throw new DispatchError(`the result is ${RESULTS.join(', ')}`);
    slotContext(slot).state.writeResult({ result, note });
    out(`${slot}: ${result} noted`);
    return 0;
  },
};

try {
  const [name, ...args] = process.argv.slice(2);
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw new DispatchError(`usage: node tools/dispatch.mjs ${Object.keys(COMMANDS).join(' | ')} (see the top of this file)`);
  process.exitCode = await COMMANDS[name](args);
} catch (e) {
  if (!(e instanceof DispatchError || e instanceof PmError || e instanceof AgentsError)) throw e;
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
