// `install <slot>` and `remove <slot>`: the two folders of a slot and its timer (systemd user timer or Windows scheduled task).
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MAIN_REF, settings } from '../pm/config.mjs';
import { projectKey } from '../pm/root.mjs';
import { DispatchError } from './error.mjs';

const EVERY_MINUTES = 30;
export const unitName = (slot) => `aiassistant-${projectKey()}-${slot}`;

export function unitFiles(slot, { root, node, env }) {
  const vars = ['PATH', 'AIASSISTANT_REPO', 'SSH_AUTH_SOCK'].filter((k) => env[k]).map((k) => `Environment="${k}=${env[k]}"`).join('\n');
  return {
    [`${unitName(slot)}.service`]: `[Unit]
Description=${settings.project}, one look at the orders of ${slot}

[Service]
Type=oneshot
WorkingDirectory=${root}
${vars}
ExecStart="${node}" tools/dispatch.mjs tick ${slot}
# The session is started detached and must outlive the tick.
KillMode=process
`,
    [`${unitName(slot)}.timer`]: `[Unit]
Description=${settings.project}, orders of ${slot} every ${EVERY_MINUTES} minutes

[Timer]
OnBootSec=3min
OnUnitActiveSec=${EVERY_MINUTES}min
OnActiveSec=1min

[Install]
WantedBy=timers.target
`,
  };
}

export function windowsTask(slot, { root, bash }) {
  return ['/Create', '/TN', unitName(slot), '/SC', 'MINUTE', '/MO', String(EVERY_MINUTES), '/TR', `"${bash}" -lc 'cd ${root} && node tools/dispatch.mjs tick ${slot}'`, '/RL', 'LIMITED', '/F'];
}

function must(ctx, cmd, args, cwd) {
  const r = ctx.sys.run(cmd, args, { cwd, env: ctx.sys.env });
  if (r.status !== 0) throw new DispatchError(`${cmd} ${args.slice(0, 3).join(' ')} failed: ${(r.stderr || r.stdout).trim()}`);
}

function addFolder(ctx, folder) {
  if (existsSync(folder)) { ctx.out(`${folder}: exists, left as it is`); return; }
  must(ctx, 'git', ['worktree', 'add', '--detach', folder, MAIN_REF], ctx.cwd);
  ctx.out(`${folder}: created`);
}

const unitDir = () => join(homedir(), '.config', 'systemd', 'user');

export function install(ctx) {
  must(ctx, 'git', ['fetch', '--quiet', 'origin'], ctx.cwd);
  addFolder(ctx, ctx.root);
  addFolder(ctx, ctx.sessionFolder);
  if (ctx.sys.platform === 'win32') {
    must(ctx, 'schtasks', windowsTask(ctx.slot, { root: ctx.root, bash: 'C:/Program Files/Git/bin/bash.exe' }));
  } else {
    mkdirSync(unitDir(), { recursive: true });
    const files = unitFiles(ctx.slot, { root: ctx.root, node: process.execPath, env: ctx.sys.env });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(unitDir(), name), text);
    must(ctx, 'systemctl', ['--user', 'daemon-reload']);
    must(ctx, 'systemctl', ['--user', 'enable', '--now', `${unitName(ctx.slot)}.timer`]);
  }
  ctx.out(`${ctx.slot}: looks at its orders every ${EVERY_MINUTES} minutes`);
  return 0;
}

/** Stops the timer; a session in progress goes on, the folders stay. */
export function remove(ctx) {
  if (ctx.sys.platform === 'win32') must(ctx, 'schtasks', ['/Delete', '/TN', unitName(ctx.slot), '/F']);
  else {
    must(ctx, 'systemctl', ['--user', 'disable', '--now', `${unitName(ctx.slot)}.timer`]);
    for (const kind of ['service', 'timer']) rmSync(join(unitDir(), `${unitName(ctx.slot)}.${kind}`), { force: true });
    must(ctx, 'systemctl', ['--user', 'daemon-reload']);
  }
  ctx.out(`${ctx.slot}: timer removed`);
  return 0;
}
