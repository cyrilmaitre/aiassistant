// The agents of the project: "agents" of aiassistant.json, one key per agent.
// `command` is the program and its fixed arguments; `prompt` says how the start prompt reaches it: "argument" (appended to
// the command) or "paste" (pasted by tmux once the agent runs); `pmFolder` is the suffix of its PM folder. Optional:
// `fixesOnly` (it takes fixes only, one at a time, from the orders) and `headless`, how `dispatch` starts it without a screen:
// { command, promptVia: "stdin" | "file", env }, where {prompt} and {settings} are the paths of two files.
import { settings } from '../pm/config.mjs';

const PROMPT_MODES = ['argument', 'paste'];
const PROMPT_VIA = ['stdin', 'file'];
const NAME = /^[a-z]+$/;
const KEYS = ['command', 'prompt', 'pmFolder', 'fixesOnly', 'headless'];
const isCommand = (v) => Array.isArray(v) && v.length > 0 && v.every((a) => typeof a === 'string' && a !== '');

export class AgentsError extends Error {}

function validateHeadless(headless, where) {
  if (headless === undefined) return;
  if (!isCommand(headless?.command)) throw new AgentsError(`${where}: "headless.command" is a non-empty list of strings`);
  if (!PROMPT_VIA.includes(headless.promptVia)) throw new AgentsError(`${where}: "headless.promptVia" is ${PROMPT_VIA.join(' or ')}`);
  if (headless.promptVia === 'file' && !headless.command.some((a) => a.includes('{prompt}'))) throw new AgentsError(`${where}: "headless.command" must name {prompt}`);
  if (headless.env !== undefined && !Object.values(headless.env ?? [0]).every((v) => typeof v === 'string')) throw new AgentsError(`${where}: "headless.env" holds texts only`);
}

/** Validates the table of the agents; throws an AgentsError naming the first wrong one. */
export function validateConfig(config) {
  if (config === null || typeof config !== 'object' || Array.isArray(config)) throw new AgentsError('agents: an object, one key per agent');
  for (const [name, agent] of Object.entries(config)) {
    const where = `agent ${name}`;
    if (!NAME.test(name) || name === 'po') throw new AgentsError(`${where}: the name is lowercase letters, and not "po"`);
    if (!isCommand(agent?.command)) throw new AgentsError(`${where}: "command" is a non-empty list of strings`);
    if (!PROMPT_MODES.includes(agent.prompt)) throw new AgentsError(`${where}: "prompt" is ${PROMPT_MODES.join(' or ')}`);
    if (typeof agent.pmFolder !== 'string' || !/^pm-[a-z0-9-]+$/.test(agent.pmFolder)) throw new AgentsError(`${where}: "pmFolder" looks like pm-<name>`);
    const unknown = Object.keys(agent).find((k) => !KEYS.includes(k));
    if (unknown) throw new AgentsError(`${where}: unknown key "${unknown}"`);
    validateHeadless(agent.headless, where);
  }
  return config;
}

export const loadAgents = (table = settings.agents) => validateConfig(table);

/** The agent `name`, or an AgentsError listing the known ones. */
export function agentOf(config, name) {
  if (!Object.hasOwn(config, name)) throw new AgentsError(`unknown agent: ${name} (known: ${Object.keys(config).join(', ')})`);
  return config[name];
}
