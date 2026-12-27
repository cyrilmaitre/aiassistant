// Merge reports in assets/reports/: format, length, the line of what to try, whitelist.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkBranch } from '../../kit/tools/pm/branch.mjs';
import { Problems } from '../../kit/tools/pm/problems.mjs';
import { pushPm } from '../../kit/tools/pm/push.mjs';
import { readReports } from '../../kit/tools/pm/reports.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { checkFiles, commitAll, errorsOf, LOT_PATH, lotText, makeGitRepo, makePmFolder, originFile, runGit, tmpDir, writeFiles } from './helpers.mjs';

const DIR = 'assets/reports';
const report = ({ id = 'app-01', ids = id, title = `# ${id} — Sample merged`, body = ['- The sample works.'], toTry = 'À essayer : open the sample.' } = {}) =>
  [title, `Lots : ${ids} · Branche : lot-app-01-sample-lot · Fusion : 0123abcd`, ...body, toTry].filter((l) => l !== null).join('\n') + '\n';
const checkReport = (name, text) => checkFiles({ [LOT_PATH]: lotText(), [`${DIR}/${name}`]: text })
  .filter((l) => l.includes(DIR));

test('reports: a well-formed report passes', () => {
  assert.deepEqual(checkReport('2026-12-21-app-01.md', report()), []);
  assert.deepEqual(checkReport('2026-12-21-app-01-2.md', report()), []);
});

test('reports: more than 10 lines is an error, 10 lines pass', () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `- point ${i}`);
  assert.deepEqual(errorsOf(checkReport('2026-12-21-app-01.md', report({ body: lines(7) }))), []);
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', report({ body: lines(8) })))[0], /10 lines at most \(11\)/);
});

test('reports: a missing or empty « à essayer » line is an error', () => {
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', report({ toTry: null }))).join('\n'), /missing the line `À essayer : …`/);
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', report({ toTry: 'À essayer : ' }))).join('\n'), /À essayer/);
});

test('reports: a bad name, title or information line is an error; an unknown lot warns', () => {
  assert.match(errorsOf(checkReport('report-app-01.md', report())).join('\n'), /named AAAA-MM-JJ-<id>\.md/);
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', report({ title: 'Sample' }))).join('\n'), /first line is the title/);
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', report({ title: '# app-02 — X' }))).join('\n'), /title names app-02, the file name app-01/);
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', report({ ids: 'fix-02, app-01' }))).join('\n'), /first lot of « Lots »/);
  const text = report().replace(/^Lots : .*\n/m, '');
  assert.match(errorsOf(checkReport('2026-12-21-app-01.md', text)).join('\n'), /missing the line `Lots : /);
  const batch = checkReport('2026-12-21-app-01.md', report({ ids: 'app-01, fix-77' }));
  assert.deepEqual(errorsOf(batch), []);
  assert.match(batch.join('\n'), /WARN .*unknown lot or fix: fix-77/);
});

test('reports: newest first, by date then by sequence; a README is skipped', () => {
  const root = tmpDir();
  writeFiles(root, {
    [`${DIR}/2026-12-20-app-01.md`]: report(), [`${DIR}/2026-12-21-app-01.md`]: report(),
    [`${DIR}/2026-12-21-app-01-2.md`]: report(), [`${DIR}/2026-12-19-fix-03.md`]: report({ id: 'fix-03' }), [`${DIR}/README.md`]: 'doc\n',
  });
  const names = readReports(worktreeSource(root)).map((r) => r.fileName);
  assert.deepEqual(names, ['2026-12-21-app-01-2.md', '2026-12-21-app-01.md', '2026-12-20-app-01.md', '2026-12-19-fix-03.md']);
});

test('reports: a report on a lot branch is refused (--branch)', () => {
  const repo = makeGitRepo({ [LOT_PATH]: lotText() });
  try {
    runGit(repo.root, ['checkout', '-q', '-b', 'lot-app-01-sample-lot']);
    writeFiles(repo.root, { [`${DIR}/2026-12-21-app-01.md`]: report() });
    commitAll(repo.root, 'a report on a branch');
    const problems = new Problems();
    checkBranch(repo.root, problems);
    assert.match(problems.items.map((p) => `${p.level} ${p.file}`).join('\n'), /ERROR assets\/reports\/2026-12-21-app-01\.md/);
  } finally { repo.cleanup(); }
});

test('reports: pm push accepts assets/reports/ and still refuses other files', () => {
  const repo = makePmFolder({ [LOT_PATH]: lotText() });
  try {
    writeFiles(repo.pm, { [`${DIR}/2026-12-21-app-01.md`]: report() });
    commitAll(repo.pm, 'merge report');
    assert.equal(pushPm(repo.pm), 1);
    assert.match(originFile(repo, `${DIR}/2026-12-21-app-01.md`), /À essayer : open the sample\./);
    writeFiles(repo.pm, { [`${DIR}/2026-12-22-app-01.md`]: report(), 'apps/x.ts': 'x\n' });
    commitAll(repo.pm, 'mixed');
    assert.throws(() => pushPm(repo.pm), /outside the whitelist: apps\/x\.ts/);
  } finally { repo.cleanup(); }
});

test('reports: the home page shows the 10 latest, newest first, with the « à essayer » line, escaped', async () => {
  const files = { [LOT_PATH]: lotText() };
  for (let day = 1; day <= 12; day += 1) {
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    files[`${DIR}/${date}-app-01.md`] = report({ toTry: `À essayer : day ${day} <b>x</b>` });
  }
  const repo = makeGitRepo(files);
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  try {
    const html = await (await fetch(`http://127.0.0.1:${running.port}/`)).text();
    const part = html.slice(html.indexOf('<section id="merge-reports">'), html.indexOf('</section>', html.indexOf('<section id="merge-reports">')));
    assert.match(part, /Derniers comptes rendus de fusion/);
    assert.equal((part.match(/class="merge-report"/g) ?? []).length, 10);
    assert.ok(part.indexOf('2026-12-12') < part.indexOf('2026-12-11'), 'newest first');
    assert.doesNotMatch(part, /2026-12-02|2026-12-01/);
    assert.match(part, /À essayer :<\/strong> day 12 &lt;b&gt;x&lt;\/b&gt;/);
    assert.match(part, /<a href="\/lot\/app-01">/);
  } finally { await running.close(); repo.cleanup(); }
});
