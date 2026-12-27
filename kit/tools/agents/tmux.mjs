// The tmux side of the `agents` menu. Every session lives on its own tmux socket
// (AIASSISTANT_AGENTS_SOCKET, default "aiassistant-<project>"), next to the terminals of the PO and never mixed with them.
// The commands are built as argument lists (no shell), so a prompt needs no quoting.

import { projectKey } from '../pm/root.mjs';

export function socketOf(env = process.env) {
  return env.AIASSISTANT_AGENTS_SOCKET || `aiassistant-${projectKey()}`;
}

/**
 * The argument list that starts the agent inside the session: the agent command, the prompt as last
 * argument when the agent takes it so, wrapped by systemd-inhibit so the machine does not sleep.
 */
export function agentCommand(agent, prompt, { name, inhibit }) {
  const command = [...agent.command, ...(agent.prompt === 'argument' ? [prompt] : [])];
  return inhibit ? ['systemd-inhibit', '--what=sleep:idle', '--who=agents', `--why=session ${name}`, ...command] : command;
}

/**
 * The commands that create the session, in order. `scope` starts tmux in its own systemd user scope, so
 * the tmux server does not belong to the desktop session that launched it.
 */
export function newSessionCommands({ socket, name, cwd, env, command, scope, prompt, paste }) {
  const vars = Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
  const tmux = ['-L', socket, 'new-session', '-d', '-s', name, '-c', cwd, ...vars, ...command];
  const steps = [scope ? { cmd: 'systemd-run', args: ['--user', '--scope', '--quiet', 'tmux', ...tmux] } : { cmd: 'tmux', args: tmux }];
  steps.push({ cmd: 'tmux', args: ['-L', socket, 'set-option', '-t', name, 'remain-on-exit', 'on'] });
  if (paste) {
    steps.push({ cmd: 'wait', ms: paste.delayMs });
    steps.push({ cmd: 'tmux', args: ['-L', socket, 'load-buffer', '-b', name, '-'], input: prompt });
    steps.push({ cmd: 'tmux', args: ['-L', socket, 'paste-buffer', '-d', '-p', '-b', name, '-t', name] });
    steps.push({ cmd: 'tmux', args: ['-L', socket, 'send-keys', '-t', name, 'Enter'] });
  }
  return steps;
}

export function attachArgs(socket, name) {
  return ['-L', socket, 'attach-session', '-t', name];
}

export function killArgs(socket, name) {
  return ['-L', socket, 'kill-session', '-t', name];
}

const LIST_FORMAT = '#{session_name}\t#{session_created}\t#{pane_dead}\t#{pane_pid}';

export function listArgs(socket) {
  return ['-L', socket, 'list-panes', '-a', '-F', LIST_FORMAT];
}

/** Parses `list-panes -a`: Map name -> { created (Date), dead (all panes dead), panePids }. */
export function parseList(stdout) {
  const sessions = new Map();
  for (const line of stdout.split('\n').filter(Boolean)) {
    const [name, created, dead, pid] = line.split('\t');
    const s = sessions.get(name) ?? { name, created: new Date(Number(created) * 1000), dead: true, panePids: [] };
    s.dead = s.dead && dead === '1';
    s.panePids.push(Number(pid));
    sessions.set(name, s);
  }
  return sessions;
}

/** Runs the steps of newSessionCommands with `sys.run`; stops at the first failure. */
export async function runSteps(sys, steps) {
  for (const step of steps) {
    if (step.cmd === 'wait') { await new Promise((r) => setTimeout(r, step.ms)); continue; }
    const r = sys.run(step.cmd, step.args, step.input === undefined ? {} : { input: step.input });
    if (r.status !== 0) return { ok: false, step, stderr: r.stderr.trim() };
  }
  return { ok: true };
}
