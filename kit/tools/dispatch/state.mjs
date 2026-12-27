// What a slot remembers on its machine, in one folder outside the repository: state.json (the order in progress, the
// finished ones, the last push), result.json (written by the session at its end), session.log, prompt.md, tick.lock.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { projectKey } from '../pm/root.mjs';

export const stateRoot = (env = process.env) => env.AIASSISTANT_DISPATCH_STATE || join(homedir(), '.local', 'state', 'aiassistant', projectKey(), 'dispatch');
const EMPTY = { current: null, handled: [], published: null };

export function makeState(dir, sys) {
  const path = (name) => join(dir, name);
  const json = (name) => { try { return JSON.parse(readFileSync(path(name), 'utf8')); } catch { return null; } };
  // Written beside, then renamed: a cut in the middle never leaves half a file.
  const save = (name, value) => { writeFileSync(path(`${name}.tmp`), `${JSON.stringify(value, null, 2)}\n`); renameSync(path(`${name}.tmp`), path(name)); };
  mkdirSync(dir, { recursive: true });
  return {
    dir,
    path,
    /** The memory of the slot; on a machine that lost it, the finished orders come back from the published status. */
    load: (published) => json('state.json') ?? { ...EMPTY, handled: published?.handled ?? [] },
    save: (value) => save('state.json', value),
    result: () => json('result.json'),
    writeResult: (value) => save('result.json', value),
    clearResult: () => rmSync(path('result.json'), { force: true }),
    logText: () => (existsSync(path('session.log')) ? readFileSync(path('session.log'), 'utf8') : ''),
    /** One tick at a time: a live PID holds the lock, a dead one is taken over. Returns false when busy. */
    acquireTick() {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const fd = openSync(path('tick.lock'), 'wx');
          try { writeSync(fd, `${JSON.stringify({ pid: sys.pid })}\n`); } finally { closeSync(fd); }
          return true;
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          const holder = json('tick.lock');
          if (holder && sys.alive(holder.pid)) return false;
          rmSync(path('tick.lock'), { force: true });
        }
      }
      return false;
    },
    releaseTick: () => rmSync(path('tick.lock'), { force: true }),
  };
}
