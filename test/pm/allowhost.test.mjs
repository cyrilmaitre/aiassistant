// `pm serve --allow-host <name>`: extra host names, never a wildcard, always on 127.0.0.1.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { request } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PmError } from '../../kit/tools/pm/pmerror.mjs';
import { parseAllowedHosts, startServer } from '../../kit/tools/pm/web/server.mjs';
import { LOT_PATH, lotText, makeGitRepo } from './helpers.mjs';

const PM = fileURLToPath(new URL('../../kit/tools/pm.mjs', import.meta.url));
const TS_NAME = 'desk.tail1234.ts.net';

const rawGet = (port, host) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path: '/', headers: { host } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  req.on('error', reject);
  req.end();
});

async function withServer(allowedHosts, body) {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false, allowedHosts });
  try { await body(running); } finally { await running.close(); repo.cleanup(); }
}

test('allow-host: a listed name is served (with or without a port), another name gets 403', async () => {
  await withServer([TS_NAME], async (running) => {
    const p = running.port;
    assert.equal(await rawGet(p, TS_NAME), 200);
    assert.equal(await rawGet(p, `${TS_NAME}:443`), 200);
    assert.equal(await rawGet(p, 'DESK.tail1234.ts.net'), 200);
    assert.equal(await rawGet(p, 'other.tail1234.ts.net'), 403);
    assert.equal(await rawGet(p, `evil.example:${p}`), 403);
    assert.equal(await rawGet(p, `x.${TS_NAME}`), 403);
    assert.equal(await rawGet(p, `127.0.0.1:${p}`), 200);
  });
});

test('allow-host: an empty list keeps the loopback names only', async () => {
  await withServer([], async (running) => {
    const p = running.port;
    assert.equal(await rawGet(p, TS_NAME), 403);
    assert.equal(await rawGet(p, `localhost:${p}`), 200);
    assert.equal(await rawGet(p, 'localhost'), 403);
  });
});

test('allow-host: the server still listens on 127.0.0.1 only', async () => {
  await withServer([TS_NAME], async (running) => {
    assert.equal(running.server.address().address, '127.0.0.1');
  });
});

test('allow-host: "all", a wildcard or a malformed name is refused', () => {
  for (const bad of ['*', 'all', 'tous', 'ANY', '*.ts.net', '0.0.0.0', 'desk..net', 'desk/x', '-desk', 'a b']) {
    assert.throws(() => parseAllowedHosts([bad]), PmError, bad);
  }
  assert.deepEqual(parseAllowedHosts(['Desk.Tail1234.ts.net', 'a.b,c']), ['desk.tail1234.ts.net', 'a.b', 'c']);
  assert.deepEqual(parseAllowedHosts([]), []);
});

test('allow-host: pm serve refuses a wildcard before listening', () => {
  const run = spawnSync('node', [PM, 'serve', '--port', '0', '--no-fetch', '--allow-host', '*'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /never a wildcard nor "all"/);
});
