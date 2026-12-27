// The tick of a slot on a fake machine and a fake repository: no git, no process, no agent.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { statusFileErrors } from '../../kit/tools/pm/ongoing.mjs';
import { makeState } from '../../kit/tools/dispatch/state.mjs';
import { tick } from '../../kit/tools/dispatch/tick.mjs';

let w;
const lot = (id, header = {}) => ({ header: { id, status: 'ready', depends_on: [], ...header }, tasks: [] });
const order = (n, lots, resume = false) => ({ id: `2026-12-27-${n}`, lots, resume });

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'aia-dispatch-test-'));
  w = { dir, orders: [order(1, ['app-01'])], lots: [lot('app-01'), lot('app-02')], pushed: [], launched: [], processes: new Map(), time: Date.UTC(2026, 11, 27, 12), memory: 8, fetch: true, pushError: null, afterPush: null };
  const sys = { pid: process.pid, alive: () => true, now: () => new Date(w.time), freeMemGb: () => w.memory, identity: (pid) => w.processes.get(pid) ?? null };
  const repo = {
    update: () => w.fetch, orders: () => w.orders, status: () => w.published ?? null, lots: () => ({ lots: w.lots }), inMain: () => '-', main: () => w.main ?? null,
    pushStatus: async (s) => {
      if (w.pushError) return w.pushError;
      assert.deepEqual(statusFileErrors(s), [], 'every published status passes pm check');
      w.pushed.push(s); w.afterPush?.(); return null;
    },
  };
  const startSession = async (_ctx, lots, resume) => {
    const pid = 100 + w.launched.length;
    w.launched.push({ lots, resume }); w.processes.set(pid, `start-${pid}`);
    return { pid, identity: `start-${pid}` };
  };
  w.ctx = { sys, repo, startSession, minFreeMemGb: 3, out: () => {}, state: makeState(dir, sys) };
});
afterEach(() => rmSync(w.dir, { recursive: true, force: true }));
const last = () => w.pushed.at(-1);
const die = () => w.processes.clear();

test('an order is published as taken before the session starts, and starts once', async () => {
  w.afterPush = () => assert.equal(w.launched.length, 0);
  assert.equal(await tick(w.ctx), 'started');
  assert.equal(last().current.lots[0], 'app-01');
  assert.equal(await tick(w.ctx), 'running');
  assert.equal(w.launched.length, 1);
});

test('no session without a published claim, nor for an order withdrawn meanwhile', async () => {
  w.pushError = 'rejected';
  assert.equal(await tick(w.ctx), 'push');
  w.pushError = null;
  w.afterPush = () => { w.orders = []; };
  assert.equal(await tick(w.ctx), 'withdrawn');
  assert.equal(w.launched.length, 0);
});

test('a finished session gives its result, then the next order starts in the same tick', async () => {
  w.orders.push(order(2, ['app-02']));
  await tick(w.ctx);
  w.ctx.state.writeResult({ result: 'questions', note: 'two\nquestions' });
  die();
  assert.equal(await tick(w.ctx), 'started');
  assert.deepEqual([last().handled[0].result, last().handled[0].note], ['questions', 'two questions']);
  assert.deepEqual(w.launched.map((l) => l.lots[0]), ['app-01', 'app-02']);
});

test('a lot waits for its dependency; the next order goes first', async () => {
  w.lots[0].header.depends_on = ['app-02'];
  w.orders.push(order(2, ['app-02']));
  await tick(w.ctx);
  assert.deepEqual(w.launched.map((l) => l.lots[0]), ['app-02']);
});

test('a session dead without a result starts again once as a resume, then is blocked', async () => {
  await tick(w.ctx); die();
  assert.equal(await tick(w.ctx), 'relaunched');
  assert.equal(w.launched[1].resume, true);
  die();
  assert.equal(await tick(w.ctx), 'idle');
  assert.equal(last().handled[0].result, 'blocked');
  assert.equal(w.launched.length, 2);
});

test('a usage limit never blocks a lot', async () => {
  await tick(w.ctx);
  for (let i = 0; i < 5; i += 1) {
    writeFileSync(w.ctx.state.path('session.log'), "You've hit your weekly limit · resets Monday");
    die();
    assert.equal(await tick(w.ctx), 'limit');
  }
  assert.equal(w.launched.at(-1).resume, true);
  assert.deepEqual(last().handled, []);
});

test('a sign-in that ended does not block the lot and is shown to the PO; a warning too', async () => {
  await tick(w.ctx);
  writeFileSync(w.ctx.state.path('session.log'), 'Warning: this sign-in can end at any time');
  assert.equal(await tick(w.ctx), 'running');
  assert.deepEqual(last().manual, ['loginSoon']);
  writeFileSync(w.ctx.state.path('session.log'), 'Not logged in · Please run /login');
  die();
  assert.equal(await tick(w.ctx), 'login');
  assert.deepEqual([last().info, last().manual, last().handled], ['login', ['login'], []]);
});

test('main red twice in a row: fixes start, lots wait; once: everything starts', async () => {
  w.lots.push(lot('fix-01'));
  w.orders.push(order(2, ['fix-01']));
  w.main = { result: 'red', reds: 2 };
  await tick(w.ctx);
  assert.deepEqual(w.launched.map((l) => l.lots[0]), ['fix-01']);
  w.ctx.state.writeResult({ result: 'done', note: '' });
  die();
  assert.equal(await tick(w.ctx), 'idle');
  assert.deepEqual([last().info, last().detail], ['mainRed', 'app-01']);
  w.main = { result: 'red', reds: 1 };
  assert.equal(await tick(w.ctx), 'started');
});

test('another process with the same PID is not the session', async () => {
  await tick(w.ctx);
  w.processes.set(100, 'someone else');
  assert.equal(await tick(w.ctx), 'relaunched');
});

test('a sign of life every 6 hours, no commit in between', async () => {
  w.orders = [];
  await tick(w.ctx); await tick(w.ctx);
  assert.equal(w.pushed.length, 1);
  w.time += 6 * 3600 * 1000;
  await tick(w.ctx);
  assert.equal(w.pushed.length, 2);
});

test('low memory, a failed fetch or a lot on hold starts nothing', async () => {
  w.memory = 1;
  assert.equal(await tick(w.ctx), 'idle');
  w.memory = 8; w.fetch = false;
  assert.equal(await tick(w.ctx), 'fetch');
  w.fetch = true; w.lots[0].header.status = 'on_hold';
  assert.equal(await tick(w.ctx), 'idle');
  assert.equal(w.launched.length, 0);
});

test('a note that looks like a secret is not published; a lost state comes back from the published status', async () => {
  await tick(w.ctx);
  w.ctx.state.writeResult({ result: 'done', note: 'token: abcdef' });
  die();
  await tick(w.ctx);
  assert.match(last().handled[0].note, /^note retirée/);
  w.published = last();
  rmSync(w.ctx.state.path('state.json'));
  await tick(w.ctx);
  assert.equal(w.launched.length, 1);
});
