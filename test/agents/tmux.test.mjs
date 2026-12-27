// commands that start a session, built without a shell.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentCommand, newSessionCommands, parseList } from '../../kit/tools/agents/tmux.mjs';

const PROMPT = 'Tu es l\'orchestrateur "du lot" $HOME `x`';
const claude = { command: ['claude'], prompt: 'argument' };
const paster = { command: ['other', '--x'], prompt: 'paste' };

test('tmux: an agent that takes the prompt gets it as its last argument, untouched; systemd-inhibit wraps it', () => {
  assert.deepEqual(agentCommand(claude, PROMPT, { name: 'aia-fix-24', inhibit: false }), ['claude', PROMPT]);
  assert.deepEqual(agentCommand(claude, PROMPT, { name: 'aia-fix-24', inhibit: true }),
    ['systemd-inhibit', '--what=sleep:idle', '--who=agents', '--why=session aia-fix-24', 'claude', PROMPT]);
  assert.deepEqual(agentCommand(paster, PROMPT, { name: 'aia-fix-24', inhibit: false }), ['other', '--x']);
});

test('tmux: the session is created on its own socket, in a systemd scope, with its environment; the prompt is pasted for a paste agent', () => {
  const steps = newSessionCommands({ socket: 'test-agents', name: 'aia-fix-24', cwd: '/repo', env: { AIASSISTANT_SESSION: 'aia-fix-24' }, command: ['other'], scope: true, prompt: PROMPT, paste: { delayMs: 10 } });
  assert.deepEqual(steps[0], { cmd: 'systemd-run', args: ['--user', '--scope', '--quiet', 'tmux', '-L', 'test-agents', 'new-session', '-d', '-s', 'aia-fix-24', '-c', '/repo', '-e', 'AIASSISTANT_SESSION=aia-fix-24', 'other'] });
  assert.deepEqual(steps[1].args, ['-L', 'test-agents', 'set-option', '-t', 'aia-fix-24', 'remain-on-exit', 'on']);
  assert.equal(steps[2].cmd, 'wait');
  assert.equal(steps[3].input, PROMPT);
  assert.deepEqual(steps[4].args.slice(2), ['paste-buffer', '-d', '-p', '-b', 'aia-fix-24', '-t', 'aia-fix-24']);
  assert.deepEqual(steps[5].args.slice(2), ['send-keys', '-t', 'aia-fix-24', 'Enter']);
  const direct = newSessionCommands({ socket: 's', name: 'aia-fix-24', cwd: '/r', env: {}, command: ['claude', PROMPT], scope: false, prompt: PROMPT, paste: null });
  assert.equal(direct.length, 2);
  assert.equal(direct[0].cmd, 'tmux');
  assert.equal(direct[0].args.at(-1), PROMPT);
});

test('tmux: list-panes output gives each session, its panes and whether they are all dead', () => {
  const sessions = parseList('aia-fix-24\t1766000000\t0\t100\naia-fix-24\t1766000000\t1\t101\naia-pm-05\t1766000600\t1\t200\n');
  assert.deepEqual(sessions.get('aia-fix-24').panePids, [100, 101]);
  assert.equal(sessions.get('aia-fix-24').dead, false);
  assert.equal(sessions.get('aia-pm-05').dead, true);
  assert.equal(sessions.get('aia-pm-05').created.toISOString(), '2025-12-17T19:43:20.000Z');
});
