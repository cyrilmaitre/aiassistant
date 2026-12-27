// cleanup deletes nothing while any check fails; it never uses --force.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { commitAll, makeGitRepo, runGit } from '../pm/helpers.mjs';
import { cleanSession } from '../../kit/tools/agents/cleanup.mjs';
import { makeState } from '../../kit/tools/agents/state.mjs';
import { processesUsing, realSystem } from '../../kit/tools/agents/system.mjs';

const BRANCH = 'lot-app-01-sample';

/** A repo with a pushed lot worktree holding a target/ folder; `sys` records every command. */
function setup({ push = true } = {}) {
  const repo = makeGitRepo({});
  const worktree = join(repo.base, 'wt');
  runGit(repo.root, ['worktree', 'add', '-q', '-b', BRANCH, worktree]);
  writeFileSync(join(worktree, 'work.txt'), 'work\n');
  commitAll(worktree, 'work');
  if (push) runGit(worktree, ['push', '-q', 'origin', BRANCH]);
  writeFileSync(join(worktree, '.gitignore'), 'target/\n');
  commitAll(worktree, 'ignore target');
  if (push) runGit(worktree, ['push', '-q', 'origin', BRANCH]);
  mkdirSync(join(worktree, 'target', 'debug'), { recursive: true });
  writeFileSync(join(worktree, 'target', 'debug', 'big.bin'), Buffer.alloc(4096));
  const calls = [];
  const killed = [];
  const sys = {
    ...realSystem,
    run: (cmd, args, opts) => { calls.push([cmd, ...args]); return realSystem.run(cmd, args, opts); },
    processes: () => [{ pid: 500, ppid: 1, comm: 'tmux' }, { pid: 501, ppid: 500, comm: 'claude' }, { pid: 502, ppid: 501, comm: 'app-server' }],
    processesUsing: () => [],
    kill: (pid) => { killed.push(pid); return true; },
    now: () => new Date('2026-12-21T02:00:00Z'),
  };
  const state = makeState(join(repo.base, 'state'));
  const record = { name: 'aia-app-01', ids: ['app-01'], agent: 'claude', branch: BRANCH, worktree, startedAt: '2026-12-20T22:00:00Z', state: 'running' };
  state.saveSession(record);
  state.markDone('aia-app-01', 'merged');
  mkdirSync(state.logsOf('aia-app-01'), { recursive: true });
  return { repo, worktree, sys, state, record, calls, killed, clean: () => cleanSession(sys, state, record, { root: repo.root, socket: 'test-pm05-none', panePids: [500] }) };
}

function assertNothingDeleted(t, reason) {
  const r = t.clean();
  assert.equal(r.cleaned, false);
  assert.match(r.reasons.join('; '), reason);
  assert.ok(existsSync(join(t.worktree, 'target', 'debug', 'big.bin')), 'target/ kept');
  assert.ok(existsSync(t.worktree), 'worktree kept');
  assert.ok(existsSync(t.state.logsOf('aia-app-01')), 'logs kept');
  assert.equal(t.state.session('aia-app-01').state, 'look');
  assert.ok(t.state.journalLines().some((l) => l.includes(' look aia-app-01 ')));
  assert.ok(!t.calls.some((c) => c.includes('kill-session')), 'tmux session kept');
  t.repo.cleanup();
}

test('cleanup: changes not committed -> nothing deleted, session « à regarder »', () => {
  const t = setup();
  writeFileSync(join(t.worktree, 'work.txt'), 'changed\n');
  assertNothingDeleted(t, /changes not committed/);
});

test('cleanup: a commit not pushed -> nothing deleted', () => {
  const t = setup();
  writeFileSync(join(t.worktree, 'more.txt'), 'x\n');
  commitAll(t.worktree, 'not pushed');
  assertNothingDeleted(t, /1 commit\(s\) not pushed to origin\/lot-app-01-sample/);
});

test('cleanup: a branch never pushed -> nothing deleted', () => {
  assertNothingDeleted(setup({ push: false }), /never pushed/);
});

test('cleanup: a folder that is not a registered worktree -> nothing deleted', () => {
  const t = setup();
  t.record.worktree = join(t.repo.base, 'state');
  const r = t.clean();
  assert.equal(r.cleaned, false);
  assert.match(r.reasons[0], /is not a registered worktree/);
  assert.ok(existsSync(join(t.worktree, 'target')));
  t.repo.cleanup();
});

test('cleanup: another process still in the worktree -> nothing deleted', () => {
  const t = setup();
  t.sys.processesUsing = () => [777];
  assertNothingDeleted(t, /processes still use the worktree: 777/);
});

test('cleanup: a machine without /proc (Windows) cannot prove the worktree is free -> nothing deleted', () => {
  const t = setup();
  t.sys.processesUsing = () => null;
  assertNothingDeleted(t, /cannot list the processes on this machine/);
});

test('cleanup: processesUsing is null without a /proc folder', () => {
  assert.equal(processesUsing('/x', '/nonexistent-proc'), null);
  // the real /proc: a list on Linux; null on Windows, which has none 
  const using = processesUsing('/nonexistent-dir');
  if (existsSync('/proc')) assert.ok(Array.isArray(using));
  else assert.equal(using, null);
});

test('cleanup: all checks pass -> session processes stopped by pid, logs, target/ and worktree removed, tmux closed, journal written', () => {
  const t = setup();
  const r = t.clean();
  assert.deepEqual(r, { cleaned: true, reasons: [], freed: r.freed });
  assert.ok(r.freed >= 4096, `freed ${r.freed}`);
  assert.deepEqual(t.killed, [502, 501], 'children first, never the pane itself');
  assert.ok(!existsSync(t.worktree));
  assert.ok(!existsSync(t.state.logsOf('aia-app-01')));
  assert.ok(t.calls.some((c) => c.join(' ') === `git -C ${t.repo.root} worktree remove ${t.worktree}`));
  assert.ok(t.calls.some((c) => c.join(' ') === 'tmux -L test-pm05-none kill-session -t aia-app-01'));
  assert.ok(!t.calls.some((c) => c.includes('--force') || c.includes('-f')), 'never --force');
  assert.equal(t.state.session('aia-app-01'), null);
  assert.match(t.state.journalLines().at(-1), /end aia-app-01 freed=\d+ report="merged"/);
  assert.match(runGit(t.repo.root, ['branch', '--list', BRANCH]), /lot-app-01-sample/, 'the branch stays');
  t.repo.cleanup();
});
