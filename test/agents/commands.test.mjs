// `agents new`, list, done and clean. The real tmux test uses a test socket of its own
// (test-agents-<pid>), never the agents socket, and kills its server at the end.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LOT_PATH, lotText, makeGitRepo } from '../pm/helpers.mjs';
import { COMMANDS } from '../../kit/tools/agents/commands.mjs';
import { loadAgents } from '../../kit/tools/agents/config.mjs';
import { makeState } from '../../kit/tools/agents/state.mjs';
import { realSystem, run } from '../../kit/tools/agents/system.mjs';

const TEST_CONFIG = {
  sleeper: { command: ['sh', '-c', 'sleep 60', 'sh'], prompt: 'argument', pmFolder: 'pm-claude' },
  paster: { command: ['cat'], prompt: 'paste', pmFolder: 'pm-claude' },
};

function makeCtx(repo, overrides = {}) {
  const lines = [];
  const calls = [];
  const sys = {
    ...realSystem,
    run: (cmd, args, opts) => { calls.push([cmd, ...args]); return { status: 0, stdout: '', stderr: '' }; },
    processes: () => [],
    hasCommand: () => true,
    now: () => new Date('2026-12-20T23:00:00Z'),
    ...overrides.sys,
  };
  const ctx = {
    root: repo.root, home: repo.base, sys, env: {}, state: makeState(join(repo.base, 'state')), socket: 'test-agents-fake',
    config: loadAgents(), args: [], flags: new Set(), values: {}, out: (l) => lines.push(l), pasteDelayMs: 10, ...overrides.ctx,
  };
  return { ctx, lines, calls };
}

const call = (ctx, command, args, flags = []) => COMMANDS[command]({ ...ctx, args, flags: new Set(flags) });

test('agents new: claude gets the start prompt as an argument, in a scope, behind systemd-inhibit, with the PM folder of the agent', async () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText({ header: { owner: 'vibe' } }) });
  try {
    const { ctx, calls } = makeCtx(repo);
    assert.equal(await call(ctx, 'new', ['app-01', 'claude']), 0);
    const start = calls.find((c) => c[0] === 'systemd-run');
    assert.deepEqual(start.slice(0, 13), ['systemd-run', '--user', '--scope', '--quiet', 'tmux', '-L', 'test-agents-fake', 'new-session', '-d', '-s', 'aia-app-01', '-c', repo.root]);
    assert.ok(start.includes('systemd-inhibit') && start.includes('claude'));
    assert.match(start.at(-1), /^Tu es l'orchestrateur du lot app-01/);
    assert.match(start.at(-1), /sample-pm-claude/, '--agent claude, not the owner vibe');
    const record = ctx.state.session('aia-app-01');
    assert.equal(record.branch, 'lot-app-01-sample-lot');
    assert.equal(record.worktree, '/work/sample-app-01');
    assert.match(ctx.state.journalLines()[0], /start aia-app-01 agent=claude lots=app-01/);
    await assert.rejects(call(ctx, 'new', ['app-01', 'claude']), /session aia-app-01 already exists/);
    await assert.rejects(call(ctx, 'new', ['nope', 'claude']), /unknown lot or fix: nope/);
    await assert.rejects(call(ctx, 'new', ['app-01', 'nobody']), /unknown agent: nobody/);
  } finally { repo.cleanup(); }
});

test('agents new --resume: the resume prompt', async () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    const { ctx, calls } = makeCtx(repo);
    assert.equal(await call(ctx, 'new', ['app-01', 'vibe'], ['resume']), 0);
    const start = calls.find((c) => c[0] === 'systemd-run');
    assert.equal(start.at(-2), 'vibe');
    assert.match(start.at(-1), /^Reprise : /);
  } finally { repo.cleanup(); }
});

test('agents lock/unlock and done: the merge lock and the done signal through the commands', async () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    const { ctx, lines } = makeCtx(repo);
    assert.equal(await call(ctx, 'lock', ['app-01']), 0);
    assert.throws(() => call(ctx, 'lock', ['fix-02']), /already running: aia-app-01/);
    assert.throws(() => call(ctx, 'unlock', ['fix-02']), /belongs to aia-app-01/);
    assert.equal(await call(ctx, 'unlock', ['app-01']), 0);
    assert.equal(COMMANDS.done({ ...ctx, args: [], values: { note: 'ok' }, env: { AIASSISTANT_SESSION: 'aia-app-01' } }), 0);
    assert.equal(ctx.state.doneSignal('aia-app-01').note, 'ok');
    assert.match(lines.at(-1), /done signal written for aia-app-01/);
  } finally { repo.cleanup(); }
});

test('real tmux (test socket): a session runs, is listed « en cours », a paste agent receives the prompt, done + list cleans it', async (t) => {
  if (run('tmux', ['-V']).status !== 0) { t.skip('no tmux'); return; }
  const repo = makeGitRepo({ [LOT_PATH]: lotText(), 'assets/fixes/fix-02-x.md': lotText({ header: { id: 'fix-02', name: 'fix-02-x' }, title: '# Lot fix-02 — X' }) });
  const socket = `test-agents-${process.pid}`;
  const { ctx, lines } = makeCtx(repo, { sys: { run, hasCommand: () => false }, ctx: { socket, config: TEST_CONFIG, pasteDelayMs: 1500 } });
  try {
    assert.equal(await call(ctx, 'new', ['app-01', 'sleeper']), 0);
    assert.equal(await call(ctx, 'new', ['fix-02', 'paster']), 0);
    assert.equal(call(ctx, 'list', []), 0);
    assert.match(lines.join('\n'), /aia-app-01 {2}app-01 {2}sleeper {2}\d+ min {2}en cours/);
    assert.match(lines.join('\n'), /place libre : [\d.]+ Go · à regarder : 0/);
    const pane = run('tmux', ['-L', socket, 'capture-pane', '-p', '-J', '-S', '-', '-t', 'aia-fix-02']).stdout;
    assert.match(pane, /Tu es l'orchestrateur du lot fix-02/);
    ctx.state.markDone('aia-app-01', 'finished');
    lines.length = 0;
    assert.equal(call(ctx, 'list', []), 0);
    assert.match(lines[0], /aia-app-01: cleaned/);
    assert.equal(run('tmux', ['-L', socket, 'has-session', '-t', 'aia-app-01']).status, 1, 'session closed');
    assert.equal(run('tmux', ['-L', socket, 'has-session', '-t', 'aia-fix-02']).status, 0, 'the other one runs');
  } finally {
    run('tmux', ['-L', socket, 'kill-server']);
    rmSync(`/tmp/tmux-${process.getuid()}/${socket}`, { force: true });
    repo.cleanup();
  }
});
