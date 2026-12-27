// merge lock, the "done" signal and the session journal.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { acquireMergeLock, makeState, readLock, releaseMergeLock, sessionName } from '../../kit/tools/agents/state.mjs';

function withState(body) {
  const dir = mkdtempSync(join(tmpdir(), 'agents-state-'));
  try { body(makeState(join(dir, 'state'))); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('merge lock: one merge at a time, the second one is refused and names the holder', () => {
  withState((state) => {
    acquireMergeLock(state, 'aia-fix-24', new Date('2026-12-20T22:00:00Z'));
    assert.throws(() => acquireMergeLock(state, 'aia-pm-05'), /a merge is already running: aia-fix-24 since 2026-12-20T22:00:00.000Z/);
    assert.throws(() => releaseMergeLock(state, 'aia-pm-05'), /belongs to aia-fix-24/);
    releaseMergeLock(state, 'aia-fix-24');
    assert.equal(readLock(state), null);
    acquireMergeLock(state, 'aia-pm-05');
    assert.equal(readLock(state).owner, 'aia-pm-05');
    assert.throws(() => releaseMergeLock(makeState(join(state.dir, 'other')), 'x'), /no merge lock/);
  });
});

test('done signal and journal: written, read back, one line per event', () => {
  withState((state) => {
    const name = sessionName(['fix-24', 'fix-32']);
    assert.equal(name, 'aia-fix-24');
    assert.equal(state.doneSignal(name), null);
    state.saveSession({ name, ids: ['fix-24'], state: 'running' });
    state.markDone(name, 'merged, report written', new Date('2026-12-21T01:00:00Z'));
    assert.deepEqual(state.doneSignal(name), { name, at: '2026-12-21T01:00:00.000Z', note: 'merged, report written' });
    state.journal('start', name, 'agent=claude', new Date('2026-12-20T23:00:00Z'));
    state.journal('end', name, 'freed=10', new Date('2026-12-21T01:05:00Z'));
    assert.deepEqual(state.journalLines(), ['2026-12-20T23:00:00.000Z start aia-fix-24 agent=claude', '2026-12-21T01:05:00.000Z end aia-fix-24 freed=10']);
    state.removeSession(name);
    assert.deepEqual(state.sessions(), []);
    assert.equal(state.doneSignal(name), null);
    assert.throws(() => state.session('../x'), /not a session name/);
  });
});
