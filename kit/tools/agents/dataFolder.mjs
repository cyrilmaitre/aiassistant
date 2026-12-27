// The data folder: captures, logs and temporary files of the lots, outside the repository. The cleanup only looks inside
// this folder and never follows a link.
import { existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { settings } from '../pm/config.mjs';
import { repoDir } from '../pm/root.mjs';

export class DataError extends Error {}

export const KINDS = ['captures', 'logs', 'runs', 'tmp'];

/** `<main checkout>-data`, beside the repository, also from the worktree of a lot. */
export const dataDir = (env = process.env) => `${repoDir(env)}-data`;

/** Creates and returns the folder of one kind of data of one lot. */
export function pathOf(data, id, kind) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new DataError(`"${id}" is not a lot id (app-19, fix-90...)`);
  if (!KINDS.includes(kind)) throw new DataError(`the kind is one of ${KINDS.join(', ')}`);
  const path = join(data, id, kind);
  mkdirSync(path, { recursive: true });
  return path;
}

/** The latest change in a file or a folder, its content included; a link counts for itself. */
function newest(path) {
  const stat = lstatSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return Math.max(stat.mtimeMs, ...readdirSync(path).map((name) => newest(join(path, name))));
}

/** What is aged as one piece: each entry of a lot folder, and each file dropped at the top of the data folder. */
function entriesOf(data) {
  return readdirSync(data, { withFileTypes: true }).flatMap((e) => {
    const path = join(data, e.name);
    return e.isDirectory() ? readdirSync(path).map((name) => join(path, name)) : [path];
  });
}

/** One deletion; a file held open or refused is reported and never stops the rest. */
function attempt(failed, path, action) {
  try { action(); } catch (e) { failed.push(`${path} (${e.code ?? e.message})`); }
}

/** Deletes the entries whose latest change is older than `keepDays`, and the lot folders left empty. Returns { removed, failed }. */
export function clean({ data, now = new Date(), keepDays = settings.keepDataDays, dryRun = false }) {
  const failed = [];
  const removed = [];
  if (!data || !existsSync(data)) return { removed, failed };
  const limit = now.getTime() - keepDays * 86400000;
  for (const path of entriesOf(data)) {
    attempt(failed, path, () => {
      if (newest(path) >= limit) return;
      if (!dryRun) rmSync(path, { recursive: true, force: true });
      removed.push(path);
    });
  }
  if (dryRun) return { removed, failed };
  for (const e of readdirSync(data, { withFileTypes: true }).filter((x) => x.isDirectory())) {
    const dir = join(data, e.name);
    if (readdirSync(dir).length === 0) attempt(failed, dir, () => rmdirSync(dir));
  }
  return { removed, failed };
}
