// assets/ongoing/: the format of the orders and of the status, and what `pm check` refuses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFiles, errorsOf, LOT_PATH, lotText, machineText } from './helpers.mjs';

const machine = machineText();
const order = (id, lots, resume = false) => ({ id, lots, resume });
const file = (...orders) => JSON.stringify({ orders });
const T = '2026-12-27T12:00:00.000Z';
const status = (more = {}) => JSON.stringify({ seenAt: T, state: 'idle', info: '', detail: '', manual: [], current: null, handled: [], ...more });
const check = (files) => errorsOf(checkFiles({
  [LOT_PATH]: lotText(), 'assets/machines/desk.md': machine,
  ...Object.fromEntries(Object.entries(files).map(([k, v]) => [`assets/ongoing/${k}.json`, v])),
}));
const refused = (files, text) => {
  const errors = check(files);
  assert.ok(errors.some((e) => e.includes(text)), `expected "${text}", got:\n${errors.join('\n')}`);
};

test('a right order and a right status pass', () => {
  assert.deepEqual(check({ 'orders/desk-claude-1': file(order('2026-12-27-1', ['app-01'])), 'status/desk-claude-1': status() }), []);
});

test('an unknown lot, machine, agent, key or slot is refused', () => {
  refused({ 'orders/desk-claude-1': file(order('2026-12-27-1', ['app-99'])) }, 'unknown lot or fix app-99');
  refused({ 'orders/moon-claude-1': file() }, 'machine moon is not in');
  for (const slot of ['desk-other-1', 'desk-claude', 'desk-claude-0']) refused({ [`orders/${slot}`]: file() }, 'the file name is');
  refused({ 'orders/desk-claude-1': file({ ...order('2026-12-27-1', ['app-01']), command: 'ls' }) }, 'unknown key "command"');
  assert.deepEqual(check({ 'status/desk-claude-2': status() }), [], 'a slot just installed has no order yet');
});

test('orders only for a session the machine file allows', () => {
  refused({ 'orders/desk-claude-3': file(order('2026-12-27-1', ['app-01'])) }, 'not in the sessions of its machine');
  assert.deepEqual(check({ 'orders/desk-claude-3': file() }), [], 'an empty file is harmless');
});

test('a command slipped in a field is refused', () => {
  refused({ 'orders/desk-claude-1': file(order('2026-12-27-1', ['app-01; rm -rf /'])) }, '"lots" is missing or wrong');
  refused({ 'orders/desk-claude-1': file(order('$(id)', ['app-01'])) }, '"id" is missing or wrong');
});

test('a lot waits in one slot only, until its order is finished', () => {
  const one = file(order('2026-12-27-1', ['app-01']));
  refused({ 'orders/desk-claude-1': one, 'orders/desk-claude-2': file(order('2026-12-27-2', ['app-01'])) }, 'already waiting or running in desk-claude-1');
  refused({ 'orders/desk-vibe-1': one }, 'vibe takes one fix at a time');
  const again = file(order('2026-12-27-1', ['app-01']), order('2026-12-27-3', ['app-01'], true));
  refused({ 'orders/desk-claude-1': again }, 'already waiting or running');
  const handled = [{ order: '2026-12-27-1', lots: ['app-01'], result: 'questions', at: T, note: '' }];
  assert.deepEqual(check({ 'orders/desk-claude-1': again, 'status/desk-claude-1': status({ handled }) }), []);
});

test('a secret in a note is refused', () => {
  refused({ 'orders/desk-claude-1': file(), 'status/desk-claude-1': status({ detail: 'password: hunter2' }) }, 'not allowed here');
});

test('the manual tasks and the state of main have a format too', () => {
  const task = { machine: 'desk', since: '2026-12-27', text: 'Sign in again' };
  const main = { sha: 'abc1234', at: T, result: 'red', reds: 2, failed: ['smoke'] };
  assert.deepEqual(check({ manual: JSON.stringify({ tasks: [task] }), main: JSON.stringify(main) }), []);
  refused({ manual: JSON.stringify({ tasks: [{ ...task, machine: 'moon' }] }) }, 'machine moon is not in');
  refused({ main: JSON.stringify({ ...main, result: 'pink' }) }, '"result" is missing or wrong');
});
