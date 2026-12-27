// What the `agents` menu remembers about its sessions, in one folder outside the repository:
// sessions/<name>.json (one per session), done/<name>.json,
// logs/<name>/ (the logs of the checks of that session), journal.log, merge.lock.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { projectKey } from '../pm/root.mjs';
import { AgentsError } from './config.mjs';

/** The state folder: AIASSISTANT_AGENTS_STATE, else ~/.local/state/aiassistant/<project>/agents. */
export function stateDir(env = process.env) {
  return env.AIASSISTANT_AGENTS_STATE || join(homedir(), '.local', 'state', 'aiassistant', projectKey(), 'agents');
}

const SESSION_NAME = /^aia-[a-z]+-\d+$/;

/** The tmux session name of a set of lots: aia-<first id>. */
export function sessionName(ids) {
  return `aia-${ids[0]}`;
}

export function makeState(dir) {
  const path = (...parts) => join(dir, ...parts);
  const ensure = (sub) => { mkdirSync(path(sub), { recursive: true }); return path(sub); };
  const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  const check = (name) => { if (!SESSION_NAME.test(name)) throw new AgentsError(`not a session name: ${name}`); return name; };
  return {
    dir,
    logsOf: (name) => path('logs', check(name)),
    saveSession(record) { writeFileSync(join(ensure('sessions'), `${check(record.name)}.json`), `${JSON.stringify(record, null, 2)}\n`); },
    session: (name) => readJson(path('sessions', `${check(name)}.json`)),
    sessions() {
      if (!existsSync(path('sessions'))) return [];
      return readdirSync(path('sessions')).filter((f) => f.endsWith('.json')).sort().map((f) => readJson(path('sessions', f)));
    },
    removeSession(name) {
      rmSync(path('sessions', `${check(name)}.json`), { force: true });
      rmSync(path('done', `${name}.json`), { force: true });
    },
    /** The agent says it is done (branch pushed, report and state of the work in the lot journal). */
    markDone(name, note, now = new Date()) {
      writeFileSync(join(ensure('done'), `${check(name)}.json`), `${JSON.stringify({ name, at: now.toISOString(), note }, null, 2)}\n`);
    },
    doneSignal: (name) => readJson(path('done', `${check(name)}.json`)),
    /** One line per event, kept to understand a problem later. */
    journal(event, name, text = '', now = new Date()) {
      mkdirSync(dir, { recursive: true });
      appendFileSync(path('journal.log'), `${now.toISOString()} ${event} ${name}${text ? ` ${text}` : ''}\n`);
    },
    journalLines: () => (existsSync(path('journal.log')) ? readFileSync(path('journal.log'), 'utf8').split('\n').filter(Boolean) : []),
    lockPath: () => path('merge.lock'),
  };
}

/**
 * One merge at a time on the machine. The lock is a file created atomically (`wx`): a second
 * acquire fails and names the holder. Only the holder releases it.
 */
export function acquireMergeLock(state, owner, now = new Date()) {
  mkdirSync(state.dir, { recursive: true });
  let fd;
  try {
    fd = openSync(state.lockPath(), 'wx');
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const holder = readLock(state);
    throw new AgentsError(`a merge is already running: ${holder?.owner ?? '?'} since ${holder?.at ?? '?'} (wait, or ask the PO if it is stale)`);
  }
  try { writeSync(fd, `${JSON.stringify({ owner, at: now.toISOString() })}\n`); } finally { closeSync(fd); }
}

export function readLock(state) {
  try { return JSON.parse(readFileSync(state.lockPath(), 'utf8')); } catch { return null; }
}

export function releaseMergeLock(state, owner) {
  const holder = readLock(state);
  if (!holder) throw new AgentsError('no merge lock is held');
  if (holder.owner !== owner) throw new AgentsError(`the merge lock belongs to ${holder.owner}, not to ${owner}`);
  rmSync(state.lockPath());
}
