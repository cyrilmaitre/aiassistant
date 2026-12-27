// The commands of tools/pm.mjs. Each takes a context and returns the exit code.
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addCommand, listCommand } from './additem.mjs';
import { cardCommand, listCards } from './cardcommands.mjs';
import { CARD_KINDS } from './cards.mjs';
import { checkAnswers } from './answers.mjs';
import { runCheck } from './check.mjs';
import { DOCS, MAIN, settings } from './config.mjs';
import { gitResult } from './git.mjs';
import { loadRepo } from './load.mjs';
import { machineCommand } from './machine.mjs';
import { formatMerged, makeTrailerIndex, mergedReport, taskInMain } from './merged.mjs';
import { newIdea } from './newidea.mjs';
import { newLot } from './newlot.mjs';
import { PmError } from './pmerror.mjs';
import { processCommand } from './processcommand.mjs';
import { pushPm } from './push.mjs';
import { fetchAll, sync } from './pmfolder.mjs';
import { formatProblem, printReport } from './report.mjs';
import { renderIndex } from './roadmap.mjs';
import { MAIN_REF } from './rules/gitrules.mjs';
import { makeSource } from './source.mjs';
import { repoDir } from './root.mjs';
import { AGENTS, readResumeTemplate, readTemplate, renderResumePrompt, renderStartPrompt } from './startprompt.mjs';

import { DEFAULT_PORT, parseAllowedHosts, startServer } from './web/server.mjs';

export const INDEX_PATH = `${DOCS}/LOTS.md`;

function check({ root, ref, flags, out }) {
  const { problems } = runCheck({ root, ref, branch: flags.has('branch') });
  printReport(problems, out);
  return problems.errorCount > 0 ? 1 : 0;
}

function create({ root, args, out }) {
  const made = newLot(root, args[0], args[1]);
  out(`created and pushed ${made.path} (${made.id})`);
  return 0;
}

function createIdea({ root, args, out }) {
  const made = newIdea(root, args[0]);
  out(`created and pushed idea ${made.number}: ${made.title}`);
  return 0;
}

function syncCommand({ root, out }) {
  sync(root);
  out(`synced on ${MAIN_REF}`);
  return 0;
}

function push({ root, out }) {
  const count = pushPm(root);
  out(count === 0 ? 'nothing to push' : `pushed ${count} commit(s) to ${MAIN}`);
  return 0;
}

function merged({ root, ref, args, out }) {
  const repo = loadRepo(makeSource(root, ref));
  const reports = mergedReport(root, repo, { onlyId: args[0] ?? null });
  if (args[0] && reports.length === 0) throw new PmError(`unknown lot or fix: ${args[0]}`);
  for (const line of formatMerged(reports)) out(line);
  return 0;
}

function answers({ root, ref, args, out, readStdin }) {
  if (args[0] !== 'check') throw new PmError('usage: pm answers check  (the block is read on the standard input)');
  const { problems, entries } = checkAnswers(readStdin(), { root, ref: ref ?? MAIN_REF });
  for (const p of problems.items) out(`${p.level} block:${p.line} ${p.message}`);
  out(`${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}: ${problems.errorCount} error(s), ${problems.warnCount} warning(s)`);
  return problems.errorCount > 0 ? 1 : 0;
}

function index({ root, ref, flags, out, err }) {
  const { problems, repo } = runCheck({ root, ref });
  if (problems.errorCount > 0) {
    for (const p of problems.items.filter((i) => i.level === 'ERROR')) err(formatProblem(p));
    throw new PmError('pm check has errors: the index is not generated');
  }
  const trailers = makeTrailerIndex(root, ref ?? MAIN_REF);
  const lookup = (lotId, taskId) => {
    const lot = repo.lots.find((l) => l.header.id === lotId);
    const task = lot?.tasks.find((t) => t.id === taskId);
    return task ? taskInMain(lot, task, trailers) : '-';
  };
  const text = renderIndex(repo.lots, lookup);
  if (flags.has('write')) writeFileSync(join(root, INDEX_PATH), text);
  else out(text.replace(/\n$/, ''));
  return 0;
}

function prompt({ root, ref, args, flags, values, out, err }) {
  if (args.length === 0) throw new PmError('usage: pm prompt <id> [<id>…] [--agent <name>] [--resume]');
  if (new Set(args).size !== args.length) throw new PmError(`a lot is given twice: ${args.join(' ')}`);
  const source = makeSource(root, ref);
  const all = loadRepo(source).lots;
  const lots = args.map((id) => all.find((l) => l.header.id === id));
  const unknown = args.filter((id, i) => !lots[i]);
  if (unknown.length > 0) {
    err(`error: unknown lot or fix: ${unknown.join(', ')}`);
    return 2;
  }
  const options = { agent: values.agent };
  const template = readTemplate(source, root);
  const text = flags.has('resume')
    ? renderResumePrompt(readResumeTemplate(source, root), template, lots, options)
    : renderStartPrompt(template, lots, options);
  out(text.replace(/\n$/, ''));
  return 0;
}

async function serve({ root, ref, flags, values, lists, out }) {
  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new PmError(`invalid port: ${values.port}`);
  const allowedHosts = parseAllowedHosts(lists?.['allow-host'] ?? []);
  const options = { root, ref: ref ?? MAIN_REF, port, fetch: !flags.has('no-fetch'), allowedHosts };
  if (values['refresh-ms']) options.refreshMs = Number(values['refresh-ms']);
  if (values['poll-ms']) options.pollMs = Number(values['poll-ms']);
  const running = await startServer(options);
  out(`serving ${options.ref} on http://127.0.0.1:${running.port}${allowedHosts.length ? ` (also answers: ${allowedHosts.join(', ')})` : ''}`);
  process.on('SIGINT', () => process.exit(0));
  process.on('SIGTERM', () => process.exit(0));
  return new Promise(() => {});
}

/** Creates the PM folder of each agent beside the main checkout: a worktree detached on the main branch. */
function setup({ root, out }) {
  fetchAll(root);
  for (const { pmFolder } of Object.values(AGENTS)) {
    const folder = `${repoDir()}-${pmFolder}`;
    if (existsSync(folder)) { out(`${folder}: exists, left as it is`); continue; }
    const r = gitResult(root, ['worktree', 'add', '--detach', folder, MAIN_REF]);
    if (!r.ok) throw new PmError(`git worktree add failed: ${r.err}`);
    out(`${folder}: created`);
  }
  return 0;
}

/** Prints one setting, for the shell scripts and the agents. */
function config({ args, out }) {
  const value = (args[0] ?? '').split('.').reduce((o, key) => (o && Object.hasOwn(o, key) ? o[key] : undefined), settings);
  if (value === undefined) throw new PmError(`unknown setting: ${args[0] ?? '(none)'}`);
  out(typeof value === 'object' ? JSON.stringify(value) : String(value));
  return 0;
}

export const COMMANDS = { setup, config, add: addCommand, list: (ctx) => (Object.hasOwn(CARD_KINDS, ctx.args[0] ?? '') ? listCards(ctx) : listCommand(ctx)), card: cardCommand, process: processCommand, serve, check, new: create, 'new-idea': createIdea, sync: syncCommand, push, merged, answers, index, prompt, machine: machineCommand };
