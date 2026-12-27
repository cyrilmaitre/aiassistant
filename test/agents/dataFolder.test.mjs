// The data folder and its cleanup, in a throwaway root.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { clean, dataDir, pathOf } from '../../kit/tools/agents/dataFolder.mjs';

const NOW = new Date('2026-12-27T10:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);

function setup(t) {
  const base = mkdtempSync(join(tmpdir(), 'aia-data-test-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const data = dataDir({ AIASSISTANT_REPO: join(base, 'repo') });
  mkdirSync(data);
  return { base, data, run: (o) => clean({ data, now: NOW, ...o }) };
}

/** A file, with its folder, both `days` old. */
function put(path, days) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, 'x');
  utimesSync(path, daysAgo(days), daysAgo(days));
  utimesSync(dirname(path), daysAgo(days), daysAgo(days));
  return path;
}

test('path creates <repository>-data/<lot id>/<kind> and refuses anything else', (t) => {
  const { base, data } = setup(t);
  assert.equal(data, join(base, 'repo-data').replace(/\\/g, '/'));
  assert.equal(pathOf(data, 'app-19', 'captures'), join(data, 'app-19', 'captures'));
  assert.ok(existsSync(join(data, 'app-19', 'captures')));
  assert.throws(() => pathOf(data, '..', 'captures'), /not a lot id/);
  assert.throws(() => pathOf(data, 'app-19', '../x'), /kind is one of/);
});

test('data older than 10 days is deleted, newer data is kept', (t) => {
  const { data, run } = setup(t);
  put(join(data, 'app-01', 'captures', 'a.png'), 11);
  put(join(data, 'app-01', 'logs', 'a.log'), 9);
  put(join(data, 'app-02', 'runs', 'a.log'), 11);
  put(join(data, 'loose.log'), 11);
  assert.equal(run().removed.length, 3);
  assert.deepEqual(readdirSync(data), ['app-01'], 'a lot folder left empty goes too');
  assert.deepEqual(readdirSync(join(data, 'app-01')), ['logs']);
});

test('one recent file keeps the whole folder it is in', (t) => {
  const { data, run } = setup(t);
  put(join(data, 'app-01', 'captures', 'v2', 'new.png'), 1);
  const old = put(join(data, 'app-01', 'captures', 'old.png'), 20);
  assert.deepEqual(run().removed, []);
  assert.ok(existsSync(old));
});

test('a link is never followed: what it points to stays', (t) => {
  const { base, data, run } = setup(t);
  const kept = put(join(base, 'elsewhere', 'precious'), 90);
  put(join(data, 'app-01', 'tmp', 'a'), 11);
  symlinkSync(join(base, 'elsewhere'), join(data, 'app-01', 'tmp', 'link'), 'junction');
  clean({ data, now: new Date(Date.now() + 20 * 86400000) });
  assert.ok(!existsSync(join(data, 'app-01')));
  assert.ok(existsSync(kept));
  assert.deepEqual(run().removed, []);
});

test('--dry-run says what it would do and changes nothing', (t) => {
  const { data, run } = setup(t);
  const old = put(join(data, 'app-01', 'logs', 'a.log'), 11);
  const r = run({ dryRun: true });
  assert.equal(r.removed.length, 1);
  assert.ok(existsSync(old));
});

