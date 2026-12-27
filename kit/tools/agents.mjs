#!/usr/bin/env node
// The `agents` menu: launch, list, open and clean agent sessions on one machine. Usage:
//   node tools/agents.mjs                         list the sessions (cleans the finished ones first)
//   node tools/agents.mjs new <id> [<id>…] <agent> [--resume]
//                                                 a tmux session that runs the agent with the start prompt
//   node tools/agents.mjs open <id>               write to the session, as in any terminal (detach: Ctrl-b d)
//   node tools/agents.mjs done <id> [--note <t>]  the agent's "done" signal, at the very end of its work
//   node tools/agents.mjs clean [<id>]            clean the sessions that signalled done
//   node tools/agents.mjs lock <id> | unlock <id> the merge lock: one merge at a time
// The agents are the ones of aiassistant.json; the state is in ~/.local/state/aiassistant/<project>/agents
// (AIASSISTANT_AGENTS_STATE); the tmux socket is "aiassistant-<project>" (AIASSISTANT_AGENTS_SOCKET).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMANDS } from './agents/commands.mjs';
import { AgentsError, loadAgents } from './agents/config.mjs';
import { dataDir } from './agents/dataFolder.mjs';
import { makeState, stateDir } from './agents/state.mjs';
import { realSystem } from './agents/system.mjs';
import { rootDir } from './pm/root.mjs';
import { socketOf } from './agents/tmux.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FLAGS = ['resume'];
const VALUES = ['note'];

function parseArgs(argv) {
  const ctx = { command: argv[0] && !argv[0].startsWith('--') ? argv[0] : 'list', args: [], flags: new Set(), values: {} };
  for (let i = ctx.command === 'list' && argv[0] !== 'list' ? 0 : 1; i < argv.length; i += 1) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (name && FLAGS.includes(name)) ctx.flags.add(name);
    else if (name && VALUES.includes(name)) {
      i += 1;
      if (argv[i] === undefined) throw new AgentsError(`option --${name} needs a value`);
      ctx.values[name] = argv[i];
    } else if (name) throw new AgentsError(`unknown option: ${argv[i]}`);
    else ctx.args.push(argv[i]);
  }
  return ctx;
}

async function main(argv) {
  try {
    const parsed = parseArgs(argv);
    const run = COMMANDS[parsed.command];
    if (!run) throw new AgentsError(`usage: node tools/agents.mjs [${Object.keys(COMMANDS).join('|')}] (see the top of this file)`);
    const ctx = {
      ...parsed, root: ROOT, home: rootDir(), data: dataDir(), sys: realSystem, env: process.env, state: makeState(stateDir()),
      socket: socketOf(), config: loadAgents(), out: (l) => console.log(l),
    };
    return await run(ctx);
  } catch (e) {
    if (!(e instanceof AgentsError)) throw e;
    console.error(`error: ${e.message}`);
    return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
