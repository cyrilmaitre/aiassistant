// Runs one of the PowerShell scripts that speak to the Outlook of this Windows computer. The files used to exchange are deleted at once.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PmError } from '../pm/pmerror.mjs';

export function runOutlook(script, action, input, tmp, command = process.env.AIASSISTANT_POWERSHELL || 'powershell.exe') {
  mkdirSync(tmp, { recursive: true });
  const name = join(tmp, `outlook-${process.pid}`);
  const [data, out] = [`${name}-in.json`, `${name}-out.json`];
  writeFileSync(data, JSON.stringify(input));
  try {
    const r = spawnSync(command, ['-NoProfile', '-NonInteractive', '-File', script, '-Action', action, '-Data', data, '-Out', out], { encoding: 'utf8', timeout: 120000, windowsHide: true });
    if (r.error || r.status !== 0) throw new PmError(`Outlook: ${r.error?.message ?? (r.stderr || r.stdout || '').trim().split('\n').slice(0, 3).join(' ')}`);
    return JSON.parse(readFileSync(out, 'utf8').replace(/^\ufeff/, ''));
  } finally { for (const f of [data, out]) rmSync(f, { force: true }); }
}
