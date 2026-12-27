// What the `agents` menu reads from the machine: commands, processes (Linux /proc),
// free space. Everything is in one object so the
// tests can give a fake one.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, readlinkSync, statfsSync } from 'node:fs';
import { sep } from 'node:path';

/** Runs a command without a shell; returns { status, stdout, stderr }. */
export function run(command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (r.error) return { status: 127, stdout: '', stderr: r.error.message };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** Every process we can read: { pid, ppid, comm }. */
export function listProcesses(procDir = '/proc') {
  if (!existsSync(procDir)) return [];
  const out = [];
  for (const entry of readdirSync(procDir)) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = readFileSync(`${procDir}/${entry}/stat`, 'utf8');
      const close = stat.lastIndexOf(')');
      const comm = stat.slice(stat.indexOf('(') + 1, close);
      const ppid = Number(stat.slice(close + 2).split(' ')[1]);
      out.push({ pid: Number(entry), ppid, comm });
    } catch { /* the process ended */ }
  }
  return out;
}

/** The pids below `roots` (not the roots themselves), deepest first so children stop before parents. */
export function descendantsOf(processes, roots) {
  const children = new Map();
  for (const p of processes) children.set(p.ppid, [...(children.get(p.ppid) ?? []), p.pid]);
  const found = [];
  const walk = (pid, depth) => { for (const c of children.get(pid) ?? []) { found.push({ pid: c, depth }); walk(c, depth + 1); } };
  for (const r of roots) walk(r, 0);
  return found.sort((a, b) => b.depth - a.depth).map((x) => x.pid);
}

const inside = (path, dir) => path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);

/**
 * The pids whose current folder or an open file is inside `dir` (the ones we may read); null when the
 * machine has no /proc (Windows): then nobody can say the folder is free, and the cleanup deletes nothing.
 */
export function processesUsing(dir, procDir = '/proc') {
  if (!existsSync(procDir)) return null;
  const found = [];
  for (const { pid } of listProcesses(procDir)) {
    const links = [];
    try { links.push(readlinkSync(`${procDir}/${pid}/cwd`)); } catch { /* not ours */ }
    try { for (const fd of readdirSync(`${procDir}/${pid}/fd`)) { try { links.push(readlinkSync(`${procDir}/${pid}/fd/${fd}`)); } catch { /* closed */ } } } catch { /* not ours */ }
    if (links.some((l) => inside(l, dir))) found.push(pid);
  }
  return found;
}

export function freeBytes(path) {
  const s = statfsSync(path);
  return s.bavail * s.bsize;
}

export function hasCommand(name) {
  return run('sh', ['-c', `command -v ${name}`]).status === 0;
}

/** The real machine. */
export const realSystem = {
  run,
  processes: () => listProcesses(),
  processesUsing: (dir) => processesUsing(dir),
  freeBytes,
  hasCommand,
  kill: (pid, signal = 'SIGTERM') => { try { process.kill(pid, signal); return true; } catch { return false; } },
  exists: existsSync,
  now: () => new Date(),
};
