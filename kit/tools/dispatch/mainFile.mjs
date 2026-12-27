// `report <green|red>`: publishes the state of the main branch in ongoing/main.json, for the PO page and for the slots
// (two red reports in a row: they start fixes only).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DOCS, MAIN_REF } from '../pm/config.mjs';
import { git, headSha, tryGit } from '../pm/git.mjs';
import { MAIN_PATH, mainFileErrors, TEXT_MAX } from '../pm/ongoing.mjs';
import { requireClean, sync } from '../pm/pmfolder.mjs';
import { pushPm } from '../pm/push.mjs';
import { DispatchError } from './error.mjs';

const NAMES_MAX = 10;

function previous(root) {
  const file = join(root, MAIN_PATH);
  if (!existsSync(file)) return null;
  try { const data = JSON.parse(readFileSync(file, 'utf8')); return mainFileErrors(data).length === 0 ? data : null; } catch { return null; }
}

/** The new content: a commit reported again does not count twice. */
export function nextMain(last, { sha, green, at, failed }) {
  const short = sha.slice(0, 7);
  const again = last?.sha === short && last.result === 'red';
  return { sha: short, at, result: green ? 'green' : 'red', reds: green ? 0 : again ? last.reds : (last?.reds ?? 0) + 1, failed: green ? [] : failed };
}

/** The last commit of the main branch that changes something else than the project management files. */
function testedCommit(root) {
  return tryGit(root, ['log', '-1', '--format=%H', MAIN_REF, '--', '.', `:(exclude)${DOCS}`])?.trim() || headSha(root, MAIN_REF);
}

export function publishMain(root, result, failed, now) {
  if (!['green', 'red'].includes(result)) throw new DispatchError('usage: dispatch report <green|red> ["<what is red>"…]');
  requireClean(root);
  const names = failed.slice(0, NAMES_MAX).map((n) => n.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX));
  sync(root);
  const next = nextMain(previous(root), { sha: testedCommit(root), green: result === 'green', at: now.toISOString(), failed: names });
  mkdirSync(dirname(join(root, MAIN_PATH)), { recursive: true });
  writeFileSync(join(root, MAIN_PATH), `${JSON.stringify(next, null, 2)}\n`);
  git(root, ['add', '--', MAIN_PATH]);
  git(root, ['commit', '--quiet', '-m', `ongoing: main branch ${next.result} at ${next.sha}`]);
  pushPm(root);
  return next;
}
