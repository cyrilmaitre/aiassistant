// Inventory of the machines in assets/machines/: format, secrets, whitelist, draft command.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkBranch, isWhitelisted } from '../../kit/tools/pm/branch.mjs';
import { draftMachine } from '../../kit/tools/pm/machine.mjs';
import { Problems } from '../../kit/tools/pm/problems.mjs';
import { pushPm } from '../../kit/tools/pm/push.mjs';
import { readMachines } from '../../kit/tools/pm/machines.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { checkFiles, commitAll, errorsOf, LOT_PATH, lotText, makeGitRepo, makePmFolder, originFile, runGit, tmpDir, writeFiles } from './helpers.mjs';

const DIR = 'assets/machines';
const BASE = {
  name: 'laptop', title: 'Portable Windows 16 Go', os: 'windows', os_version: '10.0.26200', cpu: 'Intel Core i5 (8 threads)',
  memory_gb: '15.9', disk_free_gb: '33.7', gpu: 'Intel UHD', tailscale: 'laptop', roles: '[lot-sessions, ui-tests]',
  cannot: '[security]', measured: '2026-12-21', updated: '2026-12-22',
};
const machine = ({ header = {}, body = 'Mesures du 2026-12-21 : tout va bien.\n' } = {}) => {
  const merged = { ...BASE, ...header };
  const head = Object.entries(merged).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n');
  return `---\n${head}\n---\n${body}`;
};
const checkMachine = (text, file = 'laptop.md') => checkFiles({ [LOT_PATH]: lotText(), [`${DIR}/${file}`]: text }).filter((l) => l.includes(DIR));
const errors = (text, file) => errorsOf(checkMachine(text, file)).join('\n');

test('machines: a good file passes, CRLF too, a README is skipped', () => {
  assert.deepEqual(checkMachine(machine()), []);
  assert.deepEqual(checkMachine(machine().replace(/\n/g, '\r\n')), []);
  const root = tmpDir();
  writeFiles(root, { [`${DIR}/a.md`]: machine({ header: { name: 'a' } }), [`${DIR}/README.md`]: 'doc\n' });
  assert.deepEqual(readMachines(worktreeSource(root)).map((m) => m.fileName), ['a.md']);
  assert.deepEqual(errorsOf(checkFiles({ [`${DIR}/README.md`]: 'no front matter\n' })), []);
});

test('machines: missing key, unknown key, bad os, number, date, name are errors', () => {
  assert.match(errors(machine({ header: { gpu: undefined } })), /missing front matter key: gpu/);
  assert.match(errors(machine({ header: { color: 'red' } })), /unknown front matter key: color/);
  assert.match(errors(machine({ header: { os: 'beos' } })), /os must be one of linux, windows, macos/);
  assert.match(errors(machine({ header: { memory_gb: 'lots' } })), /memory_gb must be a positive number/);
  assert.match(errors(machine({ header: { disk_free_gb: '0' } })), /disk_free_gb must be a positive number/);
  assert.match(errors(machine({ header: { measured: '21/12/2026' } })), /measured must be a date/);
  assert.match(errors(machine({ header: { updated: '2026-13-45' } })), /updated must be a date/);
  assert.match(errors(machine({ header: { roles: 'lots' } })), /roles must be a list/);
  assert.match(errors(machine({ header: { sessions: '[claude-1, other-1]' } })), /a session is claude-<n> or vibe-<n>: other-1/);
  assert.match(errors(machine({ header: { sessions: '[claude-1, claude-1]' } })), /listed twice/);
  assert.match(errors(machine({ header: { name: 'desk' } })), /name \(desk\) must be the file name \(laptop\)/);
  assert.match(errors(machine({ header: { name: 'Laptop_Win' } }), 'Laptop_Win.md'), /lowercase kebab-case/);
  assert.match(errors('no front matter\n'), /must start with a front matter/);
});

test('machines: a public IP address, an e-mail or a secret is an error', () => {
  const bad = (body) => errors(machine({ body }));
  assert.match(bad('Adresse 8.8.8.8 ici\n'), /public IP address 8\.8\.8\.8/);
  assert.match(errors(machine({ header: { tailscale: '203.0.113.9' } })), /public IP address/);
  assert.match(bad('IPv6 2001:db8::1\n'), /public IP address 2001:db8::1/);
  assert.match(bad('Contact someone@example.com\n'), /e-mail address/);
  assert.match(bad('clé tskey-auth-abc123\n'), /Tailscale key/);
  assert.match(bad('ghp_abcdefghijklmnop\n'), /GitHub token/);
  assert.match(bad('github_pat_11AAAA\n'), /github_pat_/);
  assert.match(bad('sk-ant-api03-abcdef\n'), /API key/);
  assert.match(bad('-----BEGIN OPENSSH PRIVATE KEY-----\n'), /private key/);
  assert.match(bad('password: hunter2\n'), /password, token or secret/);
  assert.match(bad('token=abc\n'), /password, token or secret/);
});

test('machines: private, Tailscale and loopback addresses, Windows versions and times pass', () => {
  const body = ['10.1.2.3 192.168.1.20 172.20.0.5 100.101.102.103 127.0.0.1 169.254.1.1 fd7a:115c::1 ::1',
    'Windows 11 10.0.26200 et 10.0.22631.4602, mesuré à 14:05:33, task-list, disk-usage.', 'Le token est stocké hors du dépôt.'].join('\n') + '\n';
  assert.deepEqual(errorsOf(checkMachine(machine({ body }))), []);
  assert.match(errors(machine({ body: '172.32.0.1\n' })), /public IP/);
  assert.match(errors(machine({ body: '100.128.0.1\n' })), /public IP/);
});

test('machines: a machine file on a lot branch is refused (--branch)', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    runGit(repo.root, ['checkout', '-q', '-b', 'lot-app-01-sample-lot']);
    writeFiles(repo.root, { [`${DIR}/laptop.md`]: machine() });
    commitAll(repo.root, 'a machine on a branch');
    const problems = new Problems();
    checkBranch(repo.root, problems);
    assert.match(problems.items.map((p) => `${p.level} ${p.file}`).join('\n'), /ERROR assets\/machines\/laptop\.md/);
    assert.ok(isWhitelisted('assets/machines/desk.md'));
  } finally { repo.cleanup(); }
});

test('machines: pm push accepts assets/machines/ and still refuses other files', () => {
  const repo = makePmFolder({ [LOT_PATH]: lotText() });
  try {
    writeFiles(repo.pm, { [`${DIR}/laptop.md`]: machine() });
    commitAll(repo.pm, 'a machine');
    assert.equal(pushPm(repo.pm), 1);
    assert.match(originFile(repo, `${DIR}/laptop.md`), /^name: laptop$/m);
    writeFiles(repo.pm, { [`${DIR}/desk.md`]: machine({ header: { name: 'desk' } }), 'apps/x.ts': 'x\n' });
    commitAll(repo.pm, 'mixed');
    assert.throws(() => pushPm(repo.pm), /outside the whitelist: apps\/x\.ts/);
  } finally { repo.cleanup(); }
});

const probe = (over = {}) => ({
  platform: 'win32', release: '10.0.26200', cpus: Array(8).fill({ model: 'Intel(R) Core(TM) i5 @ 2.30GHz' }), totalBytes: 16 * 2 ** 30,
  freeDiskBytes: () => 33.7 * 2 ** 30, today: () => '2026-12-22', run: () => 'Intel(R) UHD Graphics 630\r\nNVIDIA GeForce GTX 1060\r\n', ...over,
});

test('machine draft: Windows and Linux drafts pass pm check once saved', () => {
  const win = draftMachine('laptop', probe());
  assert.match(win, /^os: windows$/m);
  assert.match(win, /^gpu: Intel\(R\) UHD Graphics 630 \+ NVIDIA GeForce GTX 1060$/m);
  assert.match(win, /`npm run final`/);
  assert.doesNotMatch(win, /\{\w+\}/);
  assert.deepEqual(checkMachine(win), []);
  const lspci = '00:02.0 VGA compatible controller: Intel Corporation Alder Lake GT2\n00:1f.3 Audio device: Intel\n';
  const linux = draftMachine('desk', probe({ platform: 'linux', release: '6.5.0-valve', run: () => lspci }));
  assert.match(linux, /^os: linux$/m);
  assert.match(linux, /^gpu: Intel Corporation Alder Lake GT2$/m);
  assert.match(linux, /^cannot: \[\]$/m);
  assert.doesNotMatch(linux, /\{\w+\}/);
  assert.deepEqual(checkMachine(linux, 'desk.md'), []);
});

test('machine draft: a missing command gives gpu unknown; a bad name is refused', () => {
  const missing = draftMachine('desk', probe({ platform: 'linux', run: () => { throw new Error('ENOENT'); } }));
  assert.match(missing, /^gpu: unknown$/m);
  assert.throws(() => draftMachine('Bad_Name', probe()), /usage: pm machine <name>/);
  assert.throws(() => draftMachine(undefined, probe()), /usage: pm machine <name>/);
});
