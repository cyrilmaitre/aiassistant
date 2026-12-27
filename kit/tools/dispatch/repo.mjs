// The git side of a slot: its own PM folder (detached on origin/main), used by nobody else.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { git, gitResult } from '../pm/git.mjs';
import { loadRepo } from '../pm/load.mjs';
import { mergedReport } from '../pm/merged.mjs';
import { STATUS_DIR } from '../pm/ongoing.mjs';
import { pushPm } from '../pm/push.mjs';
import { MAIN_REF } from '../pm/rules/gitrules.mjs';
import { worktreeSource } from '../pm/source.mjs';

const AUTHOR = ['-c', 'user.name=aiassistant-dispatch', '-c', 'user.email=dispatch@localhost'];

export function makeRepo(root, slot) {
  const load = () => loadRepo(worktreeSource(root));
  const fileOf = (kind) => load().ongoing[kind].find((f) => f.slot === slot)?.data ?? null;
  let merged = null;
  const discard = () => gitResult(root, ['reset', '--hard', '--quiet', MAIN_REF]);
  return {
    /** The folder holds nothing of its own: it always restarts from origin/main. False when the fetch failed. */
    update() {
      merged = null;
      return gitResult(root, ['fetch', '--quiet', '--prune', 'origin']).ok && discard().ok;
    },
    orders: () => fileOf('orders')?.orders ?? [],
    status: () => fileOf('status'),
    /** The last full review of main, or null. */
    main: () => load().ongoing.main?.data ?? null,
    lots: load,
    inMain(lotId, taskId) {
      merged ??= new Map(mergedReport(root, load()).map((r) => [r.id, r]));
      return merged.get(lotId)?.tasks.find((t) => t.id === taskId)?.inMain ?? '-';
    },
    /** Commits and pushes the status file with `pm push`; returns null or the error text. */
    pushStatus(status) {
      const path = `${STATUS_DIR}/${slot}.json`;
      try {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), `${JSON.stringify(status, null, 2)}\n`);
        git(root, ['add', '--', path]);
        git(root, [...AUTHOR, 'commit', '--quiet', '-m', `ongoing: ${slot} ${status.current ? status.current.lots.join(', ') : status.state}`]);
        pushPm(root);
        return null;
      } catch (e) {
        discard();
        return String(e.stderr || e.message).trim();
      }
    },
  };
}
