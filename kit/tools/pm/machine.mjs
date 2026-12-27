// `pm machine <name>`: measures this machine and prints a draft of its inventory file.
// Nothing is written: the agent completes the text, then saves the file from its PM folder.
import { execFileSync } from 'node:child_process';
import { statfsSync } from 'node:fs';
import os from 'node:os';
import { PmError } from './pmerror.mjs';
import { fill, projectWords, readLang } from './vocab.mjs';

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OS_NAMES = { win32: 'windows', linux: 'linux', darwin: 'macos' };
const GPU_LINE = /VGA|3D controller|Display controller/i;

/** The real probe: Node `os`, `fs.statfsSync` for the drive of `root`, one external command for the graphics card. */
export function realProbe(root) {
  return {
    platform: os.platform(),
    release: os.release(),
    cpus: os.cpus(),
    totalBytes: os.totalmem(),
    freeDiskBytes: () => { const s = statfsSync(root); return s.bavail * s.bsize; },
    run: (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] }),
    today: () => new Date().toLocaleDateString('sv-SE'),
  };
}

function attempt(fn) {
  try { return fn(); } catch { return ''; }
}

/** The graphics card names, or `unknown` when the command is missing; `none` when it lists nothing. */
export function detectGpu(probe) {
  let lines;
  if (probe.platform === 'win32') {
    const out = attempt(() => probe.run('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController).Name']));
    lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } else if (probe.platform === 'linux') {
    const out = attempt(() => probe.run('lspci', []));
    if (out === '') return 'unknown';
    lines = out.split(/\r?\n/).filter((l) => GPU_LINE.test(l)).map((l) => l.replace(/^.*?(?:VGA compatible controller|3D controller|Display controller)[^:]*:\s*/i, '').trim());
  } else return 'unknown';
  return lines.length > 0 ? lines.join(' + ') : 'unknown';
}

const round1 = (bytes) => Math.round((bytes / 2 ** 30) * 10) / 10;
// The front matter reader takes a plain text as is: only a leading quote or bracket must be avoided.
const text = (value) => String(value).replace(/\s+/g, ' ').trim() || 'unknown';

const TEMPLATE = readLang('machine-template.md');

/** The draft file (text) for `name`, from a probe (injected in the tests). */
export function draftMachine(name, probe) {
  if (!NAME.test(name ?? '')) throw new PmError('usage: pm machine <name>  (name: lowercase kebab-case, e.g. desk, laptop)');
  const osName = OS_NAMES[probe.platform] ?? 'linux';
  const cpus = probe.cpus;
  const values = {
    name, os: osName, os_version: text(probe.release), cpu: `${text(cpus[0]?.model ?? 'unknown')} (${cpus.length} threads)`,
    memory_gb: round1(probe.totalBytes), disk_free_gb: round1(probe.freeDiskBytes()), gpu: text(detectGpu(probe)),
    day: probe.today(), threads: cpus.length,
  };
  return fill(TEMPLATE, { ...projectWords, ...values });
}

export function machineCommand({ root, args, out }) {
  out(draftMachine(args[0], realProbe(root)).replace(/\n$/, ''));
  return 0;
}
