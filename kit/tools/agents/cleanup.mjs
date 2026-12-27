// The cleanup at the end of a session, done by `agents`, never by the agent.
// Rule of the PO: never delete work that is not pushed. Every check runs first; when one
// fails, nothing is deleted and the session is shown "to look at" with the reasons.
import { lstatSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { settings } from '../pm/config.mjs';
import { descendantsOf } from './system.mjs';
import { killArgs } from './tmux.mjs';

const git = (sys, cwd, args) => sys.run('git', ['-C', cwd, ...args]);

/** The checks that keep pushed work safe; returns the list of reasons not to delete (empty = safe). */
export function workChecks(sys, { root, worktree, branch }) {
  const reasons = [];
  const listed = git(sys, root, ['worktree', 'list', '--porcelain']);
  // git prints C:/x/y on Windows while node paths read C:\x\y: compare resolved paths.
  const registered = listed.status === 0 && listed.stdout.split('\n')
    .some((line) => line.startsWith('worktree ') && resolve(line.slice('worktree '.length)) === resolve(worktree));
  if (!registered) {
    return [`${worktree} is not a registered worktree of ${root}`];
  }
  const status = git(sys, worktree, ['status', '--porcelain']);
  if (status.status !== 0) reasons.push(`git status failed: ${status.stderr.trim()}`);
  else if (status.stdout.trim() !== '') reasons.push('changes not committed');
  if (git(sys, worktree, ['fetch', '-q', 'origin']).status !== 0) reasons.push('git fetch failed');
  const ahead = git(sys, worktree, ['rev-list', '--count', `origin/${branch}..HEAD`]);
  if (ahead.status !== 0) reasons.push(`branch ${branch} is not on origin (never pushed)`);
  else if (ahead.stdout.trim() !== '0') reasons.push(`${ahead.stdout.trim()} commit(s) not pushed to origin/${branch}`);
  return reasons;
}

/** Stops, by pid, the processes the session started (below its panes), children first. */
export function stopSessionProcesses(sys, panePids) {
  const pids = descendantsOf(sys.processes(), panePids);
  for (const pid of pids) sys.kill(pid, 'SIGTERM');
  return pids;
}

function sizeOf(sys, path) {
  const r = sys.run('du', ['-sb', path]);
  return r.status === 0 ? Number(r.stdout.split('\t')[0]) : 0;
}

/** Deletes the build folders of the settings (real folders, not links), then the worktree with `git worktree remove` (never --force). */
function removeWork(sys, { root, worktree }) {
  let freed = 0;
  for (const name of settings.buildFolders) {
    const folder = join(worktree, name);
    if (!sys.exists(folder) || !lstatSync(folder).isDirectory()) continue;
    freed += sizeOf(sys, folder);
    rmSync(folder, { recursive: true });
  }
  freed += sizeOf(sys, worktree);
  const removed = git(sys, root, ['worktree', 'remove', worktree]);
  if (removed.status !== 0) return { freed, error: `git worktree remove refused: ${removed.stderr.trim()}` };
  git(sys, root, ['worktree', 'prune']);
  return { freed, error: null };
}

/**
 * Cleans one finished session. Returns { cleaned, reasons, freed }. Order: checks, stop the session's
 * processes, check that nothing else uses the worktree, delete the check logs, the build folders and the worktree,
 * close the tmux session, write the journal.
 */
export function cleanSession(sys, state, record, { root, socket, panePids = [] }) {
  const hasWork = sys.exists(record.worktree);
  const reasons = hasWork ? workChecks(sys, { root, worktree: record.worktree, branch: record.branch }) : [];
  if (reasons.length === 0) {
    stopSessionProcesses(sys, panePids);
    const using = hasWork ? sys.processesUsing(record.worktree) : [];
    const users = (using ?? []).filter((pid) => !panePids.includes(pid));
    if (using === null) reasons.push('cannot list the processes on this machine (no /proc): nothing deleted');
    else if (users.length > 0) reasons.push(`processes still use the worktree: ${users.join(', ')}`);
  }
  if (reasons.length > 0) {
    state.saveSession({ ...record, state: 'look', reasons });
    state.journal('look', record.name, reasons.join('; '), sys.now());
    return { cleaned: false, reasons, freed: 0 };
  }
  rmSync(state.logsOf(record.name), { recursive: true, force: true });
  const { freed, error } = hasWork ? removeWork(sys, { root, worktree: record.worktree }) : { freed: 0, error: null };
  if (error) {
    state.saveSession({ ...record, state: 'look', reasons: [error] });
    state.journal('look', record.name, error, sys.now());
    return { cleaned: false, reasons: [error], freed };
  }
  sys.run('tmux', killArgs(socket, record.name));
  const note = state.doneSignal(record.name)?.note ?? '';
  state.journal('end', record.name, `freed=${freed}${note ? ` report=${JSON.stringify(note)}` : ''}`, sys.now());
  state.removeSession(record.name);
  return { cleaned: true, reasons: [], freed };
}
