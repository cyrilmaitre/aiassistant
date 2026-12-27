// Starts the session of an order: a new session of the agent without a screen, detached, that outlives the tick. The prompt is the one
// of `pm prompt` plus the rules of an autonomous session; the command comes from aiassistant.json, never from an order.
import { writeFileSync } from 'node:fs';
import { loadAgents } from '../agents/config.mjs';
import { settings } from '../pm/config.mjs';
import { parseSlot } from '../pm/ongoing.mjs';
import { makeSource } from '../pm/source.mjs';
import { readResumeTemplate, readTemplate, renderResumePrompt, renderStartPrompt } from '../pm/startprompt.mjs';
import { fill, projectWords, readLang, vocab } from '../pm/vocab.mjs';
import { claudeSettings } from './claudeSettings.mjs';
import { DispatchError } from './error.mjs';

// Long enough for a wrapper to have started its program.
const SETTLE_MS = 3000;

/** The PM folder of the sessions of a slot: not the one of the PM session, nor the one of the tick. */
export const sessionPmFolder = (agent, index) => `pm-lot-${agent}-${index}`;

export function buildPrompt(root, repo, { lots, resume, slot }) {
  const { agent, index } = parseSlot(slot);
  const source = makeSource(root, null);
  const table = loadAgents();
  const agents = { ...table, [agent]: { ...table[agent], pmFolder: sessionPmFolder(agent, index) } };
  const chosen = lots.map((id) => repo.lots.find((l) => l.header.id === id));
  const template = readTemplate(source, root);
  const start = resume
    ? renderResumePrompt(readResumeTemplate(source, root), template, chosen, { agent, agents })
    : renderStartPrompt(template, chosen, { agent, agents });
  return `${start}\n${fill(readLang('end-prompt.md'), { ...projectWords, slot, mergeRule: vocab.prompt.mergeEnd[settings.merge] })}`;
}

/** { cmd, args, stdin, env } of an agent, from its `headless` settings. `files`: { prompt, settings }, two paths. */
export function commandOf(agent, files, table = loadAgents()) {
  const headless = table[agent].headless;
  if (!headless) throw new DispatchError(`agent ${agent} has no "headless" command in aiassistant.json: it cannot take orders`);
  const [cmd, ...args] = headless.command.map((a) => fill(a, files));
  return { cmd, args, stdin: headless.promptVia === 'stdin' ? files.prompt : null, env: headless.env ?? {} };
}

/** Keeps the machine awake while the session runs (Linux). */
export function keepAwake({ cmd, args }, slot, available) {
  return available ? { cmd: 'systemd-inhibit', args: ['--what=sleep:idle', '--who=aiassistant', `--why=session ${slot}`, cmd, ...args] } : { cmd, args };
}

export async function startSession(ctx, lots, resume) {
  const { sys, state, slot, agent } = ctx;
  const files = { prompt: state.path('prompt.md'), settings: state.path('claude-settings.json') };
  writeFileSync(files.prompt, buildPrompt(ctx.root, ctx.repo.lots(), { lots, resume, slot }));
  writeFileSync(files.settings, `${JSON.stringify(claudeSettings(), null, 2)}\n`);
  writeFileSync(state.path('session.log'), '');
  const command = commandOf(agent, files);
  const { cmd, args } = keepAwake(command, slot, sys.hasInhibit());
  const pid = sys.spawnDetached(cmd, args, { cwd: ctx.sessionFolder, env: { ...sys.env, ...command.env }, stdinFile: command.stdin, logFile: state.path('session.log') });
  if (!pid) return { pid: null, identity: null };
  await sys.sleep(SETTLE_MS);
  return { pid, identity: sys.identity(pid) };
}
