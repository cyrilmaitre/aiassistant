#!/usr/bin/env node
// Project management tool. Usage:
//   node tools/pm.mjs check [--branch] [--ref <ref>] [--root <dir>]
//   node tools/pm.mjs new <type> <description>      (PM folder only)
//   node tools/pm.mjs new-idea "<title>"            (PM folder only)
//   node tools/pm.mjs add <project|action|risk> "<title>"… --owner <name> [--due <YYYY-MM-DD>] [--project P<n>] [--level …] [--health …]
//                            (PM folder only; --proposed instead of --owner: the PO accepts it on the page)
//   node tools/pm.mjs add request "<title>" --requester <name> [--due …] [--project …]
//   node tools/pm.mjs list <project|action|risk|request> [--project P<n>] [--owner <name>] [--late] [--all]
//   node tools/pm.mjs list <person|team|app|process|site|trip> [<words>…] [--project P<n>] [--stale] [--late]
//   node tools/pm.mjs card <name>                   (one card, and everything that names it)
//   node tools/pm.mjs process <name> [start | note "<text>" | done | failed | cancelled ["<text>"] | mode <draft|guided|alone>]
//                            (how to do it now; with an action: writes the run, PM folder only)
//   node tools/pm.mjs sync | push                   (PM folder only)
//   node tools/pm.mjs merged [<id>] [--ref <ref>]
//   node tools/pm.mjs answers check [--ref <ref>]   (block on the standard input)
//   node tools/pm.mjs index [--write]
//   node tools/pm.mjs prompt <id> [<id>…] [--agent <name>] [--resume] [--ref <ref>]
//                            (the start prompt of one or several lots or fixes, to paste to a new orchestrator;
//                             --agent picks the PM folder, --resume the prompt of a session that takes over)
//   node tools/pm.mjs machine <name>                (measures this machine, prints a draft of <docs>/machines/<name>.md; writes nothing)
//   node tools/pm.mjs setup                         (creates the PM folder of each agent beside the main checkout)
//   node tools/pm.mjs config <key>                  (prints one setting of aiassistant.json, e.g. checks.final)
//   node tools/pm.mjs serve [--port N] [--ref <ref>] [--allow-host <name>]…
//                            (read-only PO page, on 127.0.0.1 and the port of aiassistant.json; never on the network,
//                             --allow-host adds a host name it answers, e.g. the name of a tunnel; repeatable)
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMANDS } from './pm/commands.mjs';
import { PmError } from './pm/pmerror.mjs';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VALUE_OPTIONS = ['ref', 'root', 'port', 'refresh-ms', 'poll-ms', 'agent', 'owner', 'requester', 'due', 'project', 'level', 'health'];
const LIST_OPTIONS = ['allow-host'];
const FLAG_OPTIONS = ['branch', 'write', 'no-fetch', 'resume', 'proposed', 'late', 'all', 'stale'];

function parseArgs(argv) {
  const ctx = { command: argv[0], args: [], flags: new Set(), ref: null, root: DEFAULT_ROOT, values: {}, lists: {} };
  for (let i = 1; i < argv.length; i += 1) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (name && (VALUE_OPTIONS.includes(name) || LIST_OPTIONS.includes(name))) {
      i += 1;
      if (argv[i] === undefined) throw new PmError(`option --${name} needs a value`);
      if (LIST_OPTIONS.includes(name)) (ctx.lists[name] ??= []).push(argv[i]);
      else if (name === 'root') ctx.root = resolve(argv[i]);
      else if (name === 'ref') ctx.ref = argv[i];
      else ctx.values[name] = argv[i];
    } else if (name && FLAG_OPTIONS.includes(name)) ctx.flags.add(name);
    else if (name) throw new PmError(`unknown option: ${argv[i]}`);
    else ctx.args.push(argv[i]);
  }
  return ctx;
}

async function main(argv) {
  try {
    const ctx = parseArgs(argv);
    const run = COMMANDS[ctx.command];
    if (!run) throw new PmError(`usage: node tools/pm.mjs <${Object.keys(COMMANDS).join('|')}> [options] (see the comment at the top of this file)`);
    return await run({ ...ctx, out: (l) => console.log(l), err: (l) => console.error(l), readStdin: () => readFileSync(0, 'utf8') });
  } catch (e) {
    if (!(e instanceof PmError)) throw e;
    console.error(`error: ${e.message}`);
    return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
