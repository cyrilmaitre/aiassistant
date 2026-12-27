// UI test of the PO page (headless Chromium), run with:
//   AIASSISTANT_CONFIG=test/config-fr.json AIASSISTANT_PLAYWRIGHT=<folder with node_modules/playwright> node test/pm/ui/page.ui.mjs
//
// Self-contained: builds a throwaway git repository (bare origin + work clone) in a temp dir, starts
// `pm serve` on a free port of its own (never 8470), drives the page, stops the server by its PID.
// Env: PM_UI_OUT (folder for screenshots, optional). Exit code 0 = pass.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBlockFormat } from '../../../kit/tools/pm/answers-format.mjs';
import { vocab } from '../../../kit/tools/pm/vocab.mjs';
import { commitAll, lotText, makeGitRepo, runGit } from '../helpers.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const { chromium } = createRequire(join(resolve(process.env.AIASSISTANT_PLAYWRIGHT ?? '.'), 'package.json'))('playwright');
const OUT = process.env.PM_UI_OUT ?? null;
const LOT = 'assets/lots/lot-app-01-sample-lot.md';
const failures = [];
const check = (cond, label) => {
  console.log(`${cond ? 'ok' : 'FAIL'}  ${label}`);
  if (!cond) failures.push(label);
};

function freePort() {
  return new Promise((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
  });
}

async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const QUESTION = '### Q1 — Colour\nType : question · Tâche : lot\nContext text.\nRecommandation : blue.\n';
const lot = () => lotText({
  header: { id: 'app-01', name: 'lot-app-01-sample-lot', status: 'in_progress', po_test: 'todo', branches: '[]' },
  questions: QUESTION, extra: '## Ce que le PO doit pouvoir essayer\nOpen the page.\n',
});

function answersCheck(work, block) {
  return spawnSync('node', [join(REPO, 'kit/tools/pm.mjs'), 'answers', 'check', '--root', work, '--ref', 'origin/main'], { input: block, encoding: 'utf8' });
}

async function pickText(page, selector) {
  await page.waitForSelector('body[data-ready="1"]');
  return page.inputValue(selector);
}

async function copy(page) {
  await page.click('#copy');
  await page.waitForFunction(() => !document.querySelector('#copy-block').hidden && document.querySelector('#copy-output').value !== '');
  return page.inputValue('#copy-output');
}

// Stops the server by its PID and waits for its exit (at most 10 s), so its files are closed before the cleanup.
function stopServer(server) {
  if (server.exitCode !== null || server.signalCode !== null) return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(done, 10000);
    server.once('exit', () => { clearTimeout(timer); done(); });
    server.kill('SIGTERM');
  });
}

async function main() {
  const repo = makeGitRepo({ [LOT]: lot() });
  const port = await freePort();
  const server = spawn('node', [join(REPO, 'kit/tools/pm.mjs'), 'serve', '--root', repo.root, '--ref', 'origin/main', '--port', String(port), '--refresh-ms', '1000', '--poll-ms', '1000'], { stdio: 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  let browser = null;
  try {
    check(await waitFor(async () => { try { return (await fetch(`${base}/api/version`)).ok; } catch { return false; } }), `server up on port ${port} (pid ${server.pid})`);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', (e) => failures.push(`pageerror: ${e}`));
    page.on('dialog', (d) => d.accept());
    await runScenario(page, base, repo);
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
    repo.cleanup();
  }
}

// The start prompt sits at the top of main, is visible, and its button runs the copy path.
async function checkStartPrompt(page) {
  const area = page.locator('#prompt-text');
  check(await area.isVisible(), 'the start prompt is visible on the lot page');
  check(await page.evaluate(() => document.querySelector('main').firstElementChild.id === 'start-prompt'), 'the start prompt is at the top of main');
  const text = await area.inputValue();
  check(text.includes('app-01 — Sample') && !/\{\w+\}/.test(text), 'the start prompt is filled');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.click('#copy-prompt');
  await page.waitForFunction(() => document.body.dataset.promptCopied === '1');
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => text);
  // the Windows clipboard turns \n into \r\n : same text, native line ends
  check(clip.replace(/\r\n/g, '\n') === text, 'the copy button puts the prompt on the clipboard');
}

async function runScenario(page, base, repo) {
  const format = createBlockFormat(vocab.answers);
  await page.goto(base);
  await page.waitForSelector('body[data-ready="1"]');
  check((await page.textContent('h1')) === vocab.ui.title, 'home opens');
  check(!(await page.getAttribute('#banner', 'class')).includes('red'), 'banner is not red');
  check(await page.locator('#toolbar').isHidden(), 'with no draft the toolbar is hidden');
  check((await page.evaluate(() => document.body.style.paddingBottom)) === '0px', 'with no draft the bottom padding is 0');
  check((await page.locator('#waiting .question').count()) === 1, 'the open question is listed on the home');
  if (process.env.PM_UI_OUT) { mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: join(OUT, 'home.png') }); }

  await page.click('#waiting .question a');
  await page.waitForSelector('body[data-ready="1"]');
  check(page.url().endsWith('/lot/app-01'), 'the lot page opens');
  check((await page.locator('table.tasks tbody tr').count()) === 2, 'the task table has its rows');
  await checkStartPrompt(page);

  const box = page.locator('.answer[data-kind="question"]');
  await box.locator('.fill').click();
  await box.locator('textarea').fill(`${vocab.ui.okRecommendation}\nAnd more.`);
  await page.locator('.answer[data-kind="remark"] textarea').fill('A remark.');
  await page.locator('.answer[data-kind="test"] .choice', { hasText: 'partiel' }).click();
  await page.locator('.answer[data-kind="test"] textarea').fill('Text with --- and\n\nan empty line.');
  await checkToolbarOnDraft(page);
  await page.reload();
  check((await pickText(page, '.answer[data-kind="question"] textarea')).startsWith(vocab.ui.okRecommendation), 'the draft survives a reload');
  check((await page.locator('.answer[data-kind="test"] .choice.selected').textContent()) === 'partiel', 'the test choice survives a reload');

  const block = await copy(page);
  const parsed = format.parseBlock(block);
  check(parsed.errors.length === 0 && parsed.entries.length === 3, 'the copied block parses with 3 entries');
  const checked = answersCheck(repo.root, block);
  check(checked.status === 0, `pm answers check accepts the block (${checked.stdout.trim().split('\n').pop()})`);
  check(parsed.entries.some((e) => e.kind === 'test' && e.text === 'partiel\nText with --- and\n\nan empty line.'), 'the test entry keeps its text, --- and empty line');
  if (process.env.PM_UI_OUT) await page.screenshot({ path: join(OUT, 'lot.png'), fullPage: true });

  await checkBottomReachable(page);

  await changeQuestion(repo);
  check(await page.waitForSelector('#update-notice:not([hidden])', { timeout: 15000 }).then(() => true, () => false), 'typing in progress: the page shows the update notice instead of reloading');
  await page.reload();
  await page.waitForSelector('body[data-ready="1"]');
  const state = await page.locator('.answer[data-kind="question"] .draft-state').textContent();
  check(state.includes(vocab.ui.stateChanged), `the old draft is marked "${vocab.ui.stateChanged}"`);
  const after = await copy(page);
  const parsedAfter = format.parseBlock(after);
  check(parsedAfter.errors.length === 0 && parsedAfter.entries.every((e) => e.kind !== 'question') && parsedAfter.entries.length === 2, 'the changed question is excluded from the copy');
  check(answersCheck(repo.root, after).status === 0, 'pm answers check accepts the second block');

  await page.click('#clear-all');
  check((await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pm-draft|')).length)) === 0, 'Tout vider removes every draft');
  await page.goto(`${base}/ideas`);
  check((await page.textContent('h1')).startsWith(vocab.ui.ideasTitle), 'the ideas page loads');
  check(await page.locator('#toolbar').isHidden(), 'the ideas page has no toolbar without draft');
  await page.goto(`${base}/graph`);
  check((await page.locator('svg#graph a.node').count()) === 1, 'the graph shows the lot');
  if (process.env.PM_UI_OUT) await page.screenshot({ path: join(OUT, 'graph.png') });
}

// The fixed drafts bar must never hide the end of the page, whatever its height.
async function checkBottomReachable(page) {
  await page.locator('#drafts-panel summary').click();
  const listed = await page.locator('#drafts-list').textContent();
  check(listed.includes('remarque app-01') && listed.includes('test du PO app-01') && !/(^|\n)(remark|test) app/.test(listed) && !listed.includes('remark app'), 'the drafts list shows French kind labels');
  await copy(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const area = page.locator('.answer[data-kind="remark"] textarea');
  const r = await area.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const bar = document.querySelector('#toolbar').getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { top: b.top, bottom: b.bottom, barTop: bar.top, barHeight: bar.height, vh: innerHeight, hit: hit === el };
  });
  const label = `bottom of the page reachable above the bar (textarea ${Math.round(r.top)}-${Math.round(r.bottom)}, bar top ${Math.round(r.barTop)}, bar height ${Math.round(r.barHeight)}/${r.vh})`;
  check(r.top >= 0 && r.bottom <= r.barTop + 0.5 && r.hit, label);
  check(r.barHeight <= r.vh * 0.41, 'the bar height is capped at about 40 % of the window');
  if (process.env.PM_UI_OUT) await page.screenshot({ path: join(OUT, 'bottom.png') });
  await page.click('#hide-output');
  check(await page.locator('#copy-output').isHidden(), 'the copy output can be hidden again');
  await page.locator('#drafts-panel summary').click();
}

// One draft shows the bar, and the end of the page stays above it.
async function checkToolbarOnDraft(page) {
  check(await page.locator('#toolbar').isVisible(), 'with a draft the toolbar is shown');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({
    last: document.querySelector('main').lastElementChild.getBoundingClientRect().bottom,
    barTop: document.querySelector('#toolbar').getBoundingClientRect().top,
  }));
  check(r.last <= r.barTop + 0.5, `the last element of main is above the toolbar (${Math.round(r.last)} <= ${Math.round(r.barTop)})`);
}

async function changeQuestion(repo) {
  const path = join(repo.root, LOT);
  writeFileSync(path, readFileSync(path, 'utf8').replace('Context text.', 'Changed context.'));
  commitAll(repo.root, 'change the question');
  runGit(repo.root, ['push', '-q', 'origin', 'HEAD:main']);
}

try {
  await main();
} catch (e) {
  failures.push(`exception: ${e.stack ?? e}`);
}
console.log(failures.length === 0 ? 'PASS' : `FAIL (${failures.length}): ${failures.join('; ')}`);
process.exit(failures.length === 0 ? 0 : 1);
