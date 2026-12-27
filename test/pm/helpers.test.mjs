// cleanup of a throwaway repository waits for the last process that uses its folder.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { removeTree } from './helpers.mjs';

test('removeTree removes a folder that another process still uses as its current directory for a moment', async () => {
  const base = mkdtempSync(join(tmpdir(), 'pm-remove-'));
  mkdirSync(join(base, 'work'));
  const child = spawn(process.execPath, ['-e', 'console.log("up"); setTimeout(() => {}, 700)'], { cwd: join(base, 'work') });
  await new Promise((up) => child.stdout.once('data', up));
  removeTree(base);
  assert.equal(existsSync(base), false);
});
