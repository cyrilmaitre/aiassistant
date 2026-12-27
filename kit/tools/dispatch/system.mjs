// What the dispatcher asks of the machine, in one object so the tests give a fake one. Linux and Windows.
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { freemem } from 'node:os';

const WINDOWS = process.platform === 'win32';

/** Runs a command to its end; returns { status, stdout, stderr }. `input` goes to stdin. */
function run(cmd, args, { cwd, env, input, timeoutMs } = {}) {
  const r = spawnSync(cmd, args, { cwd, env, input, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (r.error) return { status: 127, stdout: '', stderr: r.error.message };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** The program name of a PID (lowercase, no extension), or null when no such process. */
function processName(pid) {
  if (WINDOWS) {
    const r = run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
    const m = /^"([^"]+)"/.exec(r.stdout.trim());
    return m ? m[1].toLowerCase().replace(/\.exe$/, '') : null;
  }
  const r = run('ps', ['-p', String(pid), '-o', 'comm=']);
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim().split('/').pop().toLowerCase() : null;
}

/** Starts a program that outlives this one; its input comes from `stdinFile`, its output goes to `logFile`. Returns its PID, or null. */
function spawnDetached(cmd, args, { cwd, env, stdinFile, logFile }) {
  const input = stdinFile ? openSync(stdinFile, 'r') : 'ignore';
  const output = openSync(logFile, 'a');
  try {
    const child = spawn(cmd, args, { cwd, env, detached: true, stdio: [input, output, output], windowsHide: true });
    child.on('error', (e) => console.error(`${cmd}: ${e.message}`));
    child.unref();
    return child.pid ?? null;
  } finally {
    closeSync(output);
    if (stdinFile) closeSync(input);
  }
}

const read = (path) => { try { return readFileSync(path, 'utf8'); } catch { return null; } };

/** What tells a process from a later one with the same PID: boot and start time on Linux, the program name elsewhere. Null when dead. */
function identity(pid) {
  if (!alive(pid)) return null;
  if (process.platform !== 'linux') return processName(pid);
  const fields = read(`/proc/${pid}/stat`)?.replace(/^.*\) /s, '').split(' ');
  if (!fields || fields[0] === 'Z') return null;
  return `${read('/proc/sys/kernel/random/boot_id')?.trim()}:${fields[19]}`;
}

export const realSystem = {
  run, alive, now: () => new Date(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), env: process.env, platform: process.platform, pid: process.pid,
  spawnDetached, identity,
  hasInhibit: () => process.platform === 'linux' && existsSync('/usr/bin/systemd-inhibit'),
  /** Linux: MemAvailable, since the free memory leaves out the caches the system can give back. */
  freeMemGb() {
    const kb = /^MemAvailable:\s+(\d+)/m.exec(read('/proc/meminfo') ?? '')?.[1];
    return kb ? Number(kb) / 1048576 : freemem() / 1073741824;
  },
};
