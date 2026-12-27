// The command and the prompt of a session, the timer files, the overview, and one real push on a throwaway repository.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { LOT_PATH, lotText, runGit, writeFiles, machineText } from '../pm/helpers.mjs';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { unitFiles, windowsTask } from '../../kit/tools/dispatch/install.mjs';
import { overview } from '../../kit/tools/dispatch/overview.mjs';
import { makeRepo } from '../../kit/tools/dispatch/repo.mjs';
import { buildPrompt, commandOf, keepAwake } from '../../kit/tools/dispatch/session.mjs';
import { realSystem } from '../../kit/tools/dispatch/system.mjs';

const T = '2026-12-27T12:00:00.000Z';
const MACHINE = machineText();

async function throwaway(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'aia-dispatch-git-'));
  try { return await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('the prompt names the PM folder of the session, the slot and the lot', () => throwaway((dir) => {
  writeFiles(dir, { [LOT_PATH]: lotText() });
  const text = buildPrompt(dir, loadRepo(worktreeSource(dir)), { lots: ['app-01'], resume: true, slot: 'desk-claude-2' });
  assert.match(text, /sample-pm-lot-claude-2/);
  assert.doesNotMatch(text, /sample-pm-claude|\{slot\}/);
  assert.match(text, /dispatch\.mjs done desk-claude-2/);
  assert.match(text, /^Reprise/);
}));

test('the command of an agent is fixed; Claude reads the prompt on stdin', () => {
  const files = { prompt: '/s/prompt.md', settings: '/s/settings.json' };
  assert.equal(commandOf('claude', files).stdin, '/s/prompt.md');
  assert.ok(commandOf('vibe', files).args.includes('/s/prompt.md'));
  assert.equal(keepAwake({ cmd: 'claude', args: ['-p'] }, 'desk-claude', true).cmd, 'systemd-inhibit');
  assert.equal(keepAwake({ cmd: 'claude', args: ['-p'] }, 'x-claude', false).cmd, 'claude');
});

test('the timers run the tick of the slot', () => {
  const files = unitFiles('desk-claude', { root: '/r', node: '/bin/node', env: { PATH: '/bin' } });
  assert.match(files['aiassistant-sample-desk-claude.service'], /tools\/dispatch\.mjs tick desk-claude\n/);
  assert.match(files['aiassistant-sample-desk-claude.service'], /KillMode=process/);
  assert.ok(windowsTask('l-claude', { root: 'C:/dev/r', bash: 'b' }).join(' ').includes('tick l-claude'));
});

test('the overview says who is offline', () => {
  const orders = [{ slot: 'desk-claude', data: { orders: [{ id: '2026-12-27-1', lots: ['app-01'], resume: false }] } }];
  const status = [{ slot: 'desk-claude', data: { seenAt: T, state: 'idle', info: '', detail: '', manual: [], current: null, handled: [] } }];
  assert.match(overview({ orders, status }, [], new Date('2026-12-27T13:00:00Z')), /idle, seen 1 h ago\n {2}waiting {2}app-01/);
  assert.match(overview({ orders, status }, [], new Date('2026-12-28T13:00:00Z')), /OFFLINE/);
  assert.match(overview({ orders, status: [] }, [], new Date(T)), /never seen/);
  assert.match(overview({ orders: [], status: [] }, [{ data: { name: 'desk', sessions: ['vibe-1'] } }], new Date(T)), /desk-vibe-1: never seen/);
});

test('a detached program gets its input, writes its log and is recognised until its end', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aia-dispatch-proc-'));
  try {
    writeFileSync(join(dir, 'in'), 'hello');
    const code = "process.stdin.on('data', (d) => { console.log(`got ${d}`); setTimeout(() => {}, 800); })";
    const pid = realSystem.spawnDetached(process.execPath, ['-e', code], { cwd: dir, env: process.env, stdinFile: join(dir, 'in'), logFile: join(dir, 'log') });
    const first = realSystem.identity(pid);
    assert.ok(first);
    for (let i = 0; i < 100 && realSystem.identity(pid) === first; i += 1) await realSystem.sleep(100);
    assert.equal(realSystem.identity(pid), null);
    assert.equal(readFileSync(join(dir, 'log'), 'utf8').trim(), 'got hello');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a status goes to main alone; a refused one leaves the folder clean', () => throwaway(async (dir) => {
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  runGit(dir, ['init', '--quiet', '--bare', '--initial-branch=main', origin]);
  runGit(dir, ['clone', '--quiet', origin, work]);
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@localhost']]) runGit(work, ['config', k, v]);
  writeFiles(work, {
    [LOT_PATH]: lotText(), 'assets/machines/desk.md': MACHINE,
    'assets/ongoing/orders/desk-claude-1.json': JSON.stringify({ orders: [] }),
  });
  runGit(work, ['add', '-A']); runGit(work, ['commit', '--quiet', '-m', 'start']); runGit(work, ['push', '--quiet', 'origin', 'HEAD:main']);
  runGit(work, ['fetch', '--quiet', 'origin']); runGit(work, ['checkout', '--quiet', '--detach', 'origin/main']);
  const repo = makeRepo(work, 'desk-claude-1');
  assert.equal(repo.update(), true);
  const status = { seenAt: T, state: 'idle', info: '', detail: '', manual: [], current: null, handled: [] };
  assert.equal(await repo.pushStatus(status), null);
  assert.equal(runGit(origin, ['diff', '--name-only', 'main~1', 'main']).trim(), 'assets/ongoing/status/desk-claude-1.json');
  assert.match(await repo.pushStatus({ ...status, state: 'flying' }), /refused/);
  assert.equal(runGit(work, ['status', '--porcelain']).trim(), '');
  assert.ok(existsSync(join(work, LOT_PATH)));
}));
