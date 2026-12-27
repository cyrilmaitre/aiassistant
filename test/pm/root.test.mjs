// The main checkout is found from git, or given by AIASSISTANT_REPO; every other folder is named after it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectKey, repoDir, rootDir } from '../../kit/tools/pm/root.mjs';

test('root: AIASSISTANT_REPO when set, the main checkout otherwise', () => {
  assert.equal(repoDir({ AIASSISTANT_REPO: '/srv/work/app/' }), '/srv/work/app');
  assert.equal(repoDir({ AIASSISTANT_REPO: 'C:\\dev\\app' }), 'C:/dev/app');
  assert.equal(rootDir({ AIASSISTANT_REPO: '/srv/work/app' }), '/srv/work');
  assert.equal(projectKey({ AIASSISTANT_REPO: '/srv/work/My App_2' }), 'my-app-2');
  assert.ok(new URL('../../', import.meta.url).pathname.startsWith(repoDir({})));
});
