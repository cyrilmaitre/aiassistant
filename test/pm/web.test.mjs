import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { test } from 'node:test';
import { renderMarkdown } from '../../kit/tools/pm/web/markdown.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { vocab } from '../../kit/tools/pm/vocab.mjs';
import { commitAll, lotText, makeGitRepo, pushFromOtherClone, runGit, writeFiles, machineText } from './helpers.mjs';

const lotPath = (n, slug = 'sample-lot') => `assets/lots/lot-app-0${n}-${slug}.md`;
const header = (n, extra = {}) => ({ id: `app-0${n}`, name: `lot-app-0${n}-sample-lot`, branches: '[]', ...extra });
const Q_OPEN = '### Q1 — Colour\nType : question · Tâche : lot\nContext text.\nRecommandation : blue.\n';
const Q_MERGE = '### Q2 — Merge now\nType : fusion · Tâche : lot · Branche : b\nRecommandation : go.\n';
const TRY = '## Ce que le PO doit pouvoir essayer\nOpen the **page**.\n';
const FIX = (n, status) => `---\nid: fix-0${n}\nname: fix-0${n}-wrong-total\ntitle: Fix number ${n}\nsummary: Wrong\ntype: fix\nstatus: ${status}\npo_test: none\nowner: claude\nbranches: []\ndepends_on: []\nsoft_depends_on: []\nwaits: ""\nsources: []\ncreated: 2026-12-13\ndone: ""\n---\n# Correction fix-0${n} — Fix number ${n}\n\n## Tâches\n### [ ] T1 — Do\n\n## Questions au PO\nAucune.\n\n## Constat\nWrong.\n`;

function fixtureFiles() {
  return {
    [lotPath(1)]: lotText({ header: header(1, { status: 'in_progress', po_test: 'todo' }), tasks: '### [x] T1 — Done\nFait : 2026-12-13\n### [~] T2 — Running\nDescription <script>alert(1)</script>.\n', questions: `${Q_OPEN}\n${Q_MERGE}`, extra: TRY, title: '# Lot app-01 — Sample' }),
    [lotPath(2)]: lotText({ header: header(2, { depends_on: '[app-01]', soft_depends_on: '[app-03]' }), title: '# Lot app-02 — Sample' }),
    [lotPath(3)]: lotText({ header: header(3, { status: 'ready' }), title: '# Lot app-03 — Sample' }),
    [lotPath(4)]: lotText({ header: header(4, { status: 'on_hold' }), title: '# Lot app-04 — Sample' }),
    [lotPath(5)]: lotText({ header: header(5, { status: 'done', done: '2026-12-13' }), tasks: '### [x] T1 — Done\nFait : 2026-12-13\n### [x] F1 — Final\nFait : 2026-12-13\n', title: '# Lot app-05 — Sample' }),
    [lotPath(6)]: lotText({ header: header(6, { status: 'ready' }), questions: Q_OPEN, title: '# Lot app-06 — Sample' }),
    'assets/fixes/fix-01-wrong-total.md': FIX(1, 'ready'),
    'assets/fixes/fix-02-wrong-total.md': FIX(2, 'done').replace('done: ""', 'done: 2026-12-13').replace('### [ ] T1 — Do', '### [x] T1 — Do\nFait : 2026-12-13'),
    // app-01 is in_progress: it stays in the PO tests rubric only with a merge report
    'assets/reports/2026-12-13-app-01.md': '# app-01 — Sample\nLots : app-01 · Branche : lot-app-01-sample-lot · Fusion : abc1234\n- First merge of app-01.\nÀ essayer : Open the page.\n',
    'assets/lots/lot-05.md': 'old format lot\n',
    'assets/IDEAS.md': '### 1 — Proposed idea\nDate : 2026-12-13 · Statut : proposée\nIdea text.\n\n### 2 — Studied idea\nDate : 2026-12-13 · Statut : à étudier\nText.\n\n### 3 — Retained `idea`\nDate : 2026-12-12 · Statut : retenue → app-03\nRetained **text**.\n\n### 4 — Dismissed idea\nDate : 2026-12-11 · Statut : écartée\nNo.\n\n### 5 — Realised idea\nDate : 2026-12-10 · Statut : réalisée\nDone.\n',
  };
}

async function withServer(files, body, options = {}) {
  const repo = makeGitRepo(files);
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false, ...options });
  const get = async (path, init) => { const r = await fetch(`http://127.0.0.1:${running.port}${path}`, init); return { status: r.status, text: await r.text(), headers: r.headers }; };
  try { await body({ get, running, repo }); } finally { await running.close(); repo.cleanup(); }
}

test('markdown: HTML is escaped first, a script never reaches the output raw', () => {
  const html = renderMarkdown('Text <script>alert(1)</script> and `<b>code</b>` **bold <i>x</i>**\n\n<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<script>') && !html.includes('<img') && !html.includes('<i>'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<code>&lt;b&gt;code&lt;\/b&gt;<\/code>/);
});

test('markdown: headings, lists, bold, strikethrough, code blocks, tables and links', () => {
  const html = renderMarkdown('# Title\n\n- one\n  - nested\n- two\n\n1. first\n\n**b** ~~gone~~ `c`\n\n```\n<raw> & code\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[site](https://example.com) [file](lot-app-05-x.md#top)');
  for (const re of [/<h2>Title<\/h2>/, /<ul><li>one<ul><li>nested<\/li><\/ul><\/li><li>two<\/li><\/ul>/, /<ol><li>first<\/li><\/ol>/, /<strong>b<\/strong> <del>gone<\/del> <code>c<\/code>/,
    /<pre><code>&lt;raw&gt; &amp; code<\/code><\/pre>/, /<table><thead><tr><th>a<\/th><th>b<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody><\/table>/, /<a href="https:\/\/example.com">site<\/a>/]) {
    assert.match(html, re);
  }
  assert.match(renderMarkdown('[file](lot-app-05-x.md#top)', { resolveLink: () => '/lot/app-05#top' }), /<a href="\/lot\/app-05#top">file<\/a>/);
  assert.ok(!renderMarkdown('[bad](javascript:alert(1))').includes('<a '));
});

test('http: GET routes answer 200, other methods 405, unknown paths and lots 404', async () => {
  await withServer(fixtureFiles(), async ({ get }) => {
    for (const path of ['/', '/graph', '/lot/app-01', '/lot/fix-01', '/api/version', '/api/targets', '/api/words', '/static/client.js', '/static/style.css', '/static/answers-format.mjs', '/raw/assets/lots/lot-05.md']) {
      assert.equal((await get(path)).status, 200, path);
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
      const r = await get('/', { method });
      assert.equal(r.status, 405, method);
      assert.equal(r.headers.get('allow'), 'GET');
    }
    assert.equal((await get('/nothing')).status, 404);
    assert.equal((await get('/lot/app-99')).status, 404);
    assert.equal((await get('/raw/assets/GDD.md')).status, 404);
  });
});

test('http: the port is taken, a clear error and no other port', async () => {
  const repo = makeGitRepo(fixtureFiles());
  const first = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  try {
    await assert.rejects(startServer({ root: repo.root, ref: 'origin/main', port: first.port, fetch: false }), /already in use \(no other port is tried\)/);
  } finally { await first.close(); repo.cleanup(); }
});

test('home: sections come in order and hold the right items', async () => {
  await withServer(fixtureFiles(), async ({ get }) => {
    const { text } = await get('/');
    const at = (s) => text.indexOf(s);
    const order = ["Ce qui m'attend", 'En cours', 'Prêts à démarrer', 'Bloqués', 'Feuille de route', 'Corrections', 'Faits'].map((h) => at(`<h2>${h}</h2>`) >= 0 ? at(`<h2>${h}</h2>`) : at(`<summary>${h}`));
    assert.ok(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), `order ${order}`);
    const part = (from, to) => text.slice(at(from), at(to));
    const waiting = part('<section id="waiting">', '<section id="in-progress">');
    assert.match(waiting, /app-01<\/a>#Q1/);
    assert.match(waiting, /Demandes de fusion<\/h3><ul><li class="question"><strong><a href="\/lot\/app-01">app-01<\/a>#Q2/);
    assert.match(waiting, /Tests du PO à faire<\/h3><ul><li><strong><a href="\/lot\/app-01">[\s\S]*<details><summary>Ce que le PO doit pouvoir essayer<\/summary>[\s\S]*<strong>page<\/strong>/);
    assert.match(waiting, /Idées proposées<\/h3><ul><li><strong>#1<\/strong> Proposed idea/);
    assert.ok(!waiting.includes('Studied idea'));
    assert.match(waiting, /<a href="\/ideas">Toutes les idées \(5\)<\/a>/);
    assert.match(text, /<nav><a href="\/">Accueil<\/a> <a href="\/follow-up">Suivi<\/a> <a href="\/directory">Annuaire<\/a> <a href="\/ideas">Idées<\/a> <a href="\/graph">/);
    assert.match(part('<section id="in-progress">', '<section id="ready">'), /app-01[\s\S]*tâche en cours : T2 Running/);
    const ready = part('<section id="ready">', '<section id="blocked">');
    assert.match(ready, /app-03/);
    assert.match(ready, /app-06[\s\S]*prêt sauf 1 question\(s\)/);
    const blocked = part('<section id="blocked">', '<section id="roadmap">');
    assert.match(blocked, /app-02[\s\S]*attend app-01/);
    assert.match(blocked, /app-04[\s\S]*suspendu par le PO/);
    assert.match(part('<section id="fixes">', '<section id="done">'), /fix-01/);
    assert.ok(!text.includes('fix-02'), 'a done fix appears nowhere');
    assert.match(part('<section id="done">', '</main>'), /app-05/);
    assert.match(text, /<section id="old-format">[\s\S]*\/raw\/assets\/lots\/lot-05\.md/);
  });
});

test('home: the type filter keeps one type; the graph hides done lots unless asked', async () => {
  await withServer(fixtureFiles(), async ({ get }) => {
    const fixOnly = (await get('/?type=fix')).text;
    assert.ok(fixOnly.includes('fix-01') && !fixOnly.includes('>app-03<'));
    const graph = (await get('/graph')).text;
    assert.match(graph, /<svg id="graph"/);
    assert.ok(graph.includes('href="/lot/app-02"') && !graph.includes('href="/lot/app-05"'));
    assert.match(graph, /class="edge soft"/);
    assert.match(graph, /class="edge"/);
    assert.ok((await get('/graph?done=1')).text.includes('href="/lot/app-05"'));
  });
});

test('home: the PO tests rubric lists what can really be tried, newest merge first ', async () => {
  const doneLot = (n, date) => lotText({
    header: header(n, { status: 'done', done: date, po_test: 'todo' }),
    tasks: '### [x] T1 — Done\nFait : 2026-12-13\n### [x] F1 — Final\nFait : 2026-12-13\n',
    extra: TRY,
    title: `# Lot app-0${n} — Sample`,
  });
  const report = (n, hash) => `# app-0${n} — Sample\nLots : app-0${n} · Branche : lot-app-0${n}-sample-lot · Fusion : ${hash}\n- Merged once.\nÀ essayer : Try app-0${n}.\n`;
  const files = {
    [lotPath(1)]: doneLot(1, '2026-12-14'), // done, no merge report: listed
    [lotPath(2)]: lotText({ header: header(2, { status: 'planned', po_test: 'todo' }), extra: TRY, title: '# Lot app-02 — Sample' }),
    [lotPath(3)]: lotText({ header: header(3, { status: 'in_progress', po_test: 'todo' }), extra: TRY, title: '# Lot app-03 — Sample' }),
    [lotPath(4)]: lotText({ header: header(4, { status: 'in_progress', po_test: 'todo' }), extra: TRY, title: '# Lot app-04 — Sample' }),
    [lotPath(5)]: doneLot(5, '2026-12-16'),
    'assets/reports/2026-12-15-app-03.md': report(3, 'abc1234'),
    'assets/reports/2026-12-17-app-05.md': report(5, 'def5678'),
  };
  await withServer(files, async ({ get }) => {
    const { text } = await get('/');
    const from = text.indexOf('<h3>Tests du PO à faire</h3>');
    const to = text.indexOf('<h3>Idées proposées</h3>');
    assert.ok(from >= 0 && to > from, 'the rubric is on the home');
    const part = text.slice(from, to);
    assert.match(part, /\/lot\/app-01/, 'a done lot to try is listed');
    assert.match(part, /\/lot\/app-03/, 'an in_progress lot with a merge report is listed');
    assert.match(part, /\/lot\/app-05/, 'a done lot with a merge report is listed');
    assert.ok(!part.includes('/lot/app-02'), 'a planned lot is not ready to try (Q1, option A)');
    assert.ok(!part.includes('/lot/app-04'), 'an in_progress lot without a merge report is not listed');
    const at = (id) => part.indexOf(`/lot/${id}`);
    assert.ok(at('app-05') < at('app-03') && at('app-03') < at('app-01'), `newest merge first (${at('app-05')}, ${at('app-03')}, ${at('app-01')})`);
    for (const id of ['app-01', 'app-03', 'app-05']) {
      assert.ok(part.includes(`data-kind="test" data-target="${id}"`), `${id} keeps its answer box`);
    }
    for (const choice of ['ok', 'ko', 'partiel']) assert.match(part, new RegExp(`data-choice="${choice}"`));
  });
});

test('lot page: header, task table with in-main and question counts, questions, journal, remark box', async () => {
  await withServer(fixtureFiles(), async ({ get }) => {
    const { text } = await get('/lot/app-01');
    assert.match(text, /<h1>app-01 — Sample<\/h1>/);
    assert.match(text, /<table class="tasks">[\s\S]*<td>T1<\/td>[\s\S]*<details><summary>Done<\/summary>/);
    assert.ok(text.includes('data-kind="question" data-target="app-01#Q1"'));
    assert.ok(text.includes('data-kind="merge" data-target="app-01#Q2"'));
    assert.ok(text.includes('data-kind="test" data-target="app-01"'));
    assert.ok(text.includes('data-kind="remark" data-target="app-01"'));
    assert.ok(!text.includes('<script>alert'), 'script text in a task description stays escaped');
    assert.ok(text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  });
});

test('banner: red with the faulty file shown raw when pm check finds an error', async () => {
  const files = { ...fixtureFiles(), [lotPath(3)]: lotText({ header: header(3, { status: 'bogus' }), title: '# Lot app-03 — Sample' }) };
  await withServer(files, async ({ get }) => {
    const { text } = await get('/');
    assert.match(text, /class="banner red"/);
    assert.match(text, /<section id="errors"[\s\S]*invalid status: bogus[\s\S]*<pre class="raw">---\nid: app-03/);
  });
});

test('banner: not red when everything is fine; red when the fetch failed', async () => {
  await withServer({ [lotPath(1)]: lotText({ header: header(1), title: '# Lot app-01 — Sample' }) }, async ({ get }) => {
    assert.match((await get('/')).text, /class="banner"/);
  });
  const repo = makeGitRepo(fixtureFiles());
  runGit(repo.root, ['remote', 'set-url', 'origin', '/nonexistent/path']);
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: true });
  try {
    const body = await (await fetch(`http://127.0.0.1:${running.port}/`)).text();
    assert.match(body, /class="banner red"[\s\S]*échec de git fetch/);
  } finally { await running.close(); repo.cleanup(); }
});

test('refresh: a new commit on origin changes /api/version after a refresh', async () => {
  await withServer(fixtureFiles(), async ({ get, running, repo }) => {
    const before = JSON.parse((await get('/api/version')).text);
    pushFromOtherClone(repo, { 'assets/IDEAS.md': `${fixtureFiles()['assets/IDEAS.md']}\n### 3 — New\nDate : 2026-12-14 · Statut : proposée\nT.\n` });
    running.store.refresh.call(null);
    const after = JSON.parse((await get('/api/version')).text);
    assert.notEqual(after.sha, before.sha);
    assert.match((await get('/')).text, /<strong>#3<\/strong> New/);
  }, { fetch: true });
});

test('serve reads the git ref only: uncommitted working tree changes are not shown', async () => {
  await withServer(fixtureFiles(), async ({ get, repo }) => {
    writeFiles(repo.root, { [lotPath(3)]: lotText({ header: header(3, { title: 'WORKTREE ONLY' }), title: '# Lot app-03 — Sample' }) });
    assert.ok(!(await get('/lot/app-03')).text.includes('WORKTREE ONLY'));
    commitAll(repo.root, 'local only');
    assert.ok(!(await get('/lot/app-03')).text.includes('WORKTREE ONLY'), 'a local commit is not origin/main either');
  });
});

test('every ui text used by the page code exists in vocab.json', () => {
  const dir = new URL('../../kit/tools/pm/web/', import.meta.url);
  const used = new Set();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
    for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/\bt\('([A-Za-z]+)'/g)) used.add(m[1]);
  }
  const client = readFileSync(new URL('static/client.js', dir), 'utf8');
  for (const m of client.matchAll(/\bui\.([A-Za-z]+)/g)) used.add(m[1]);
  assert.ok(used.size > 40);
  for (const key of used) assert.ok(key in vocab.ui, `missing ui text ${key}`);
});

const visibleText = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ');

test('visible text is in the language of the project: no raw yes / no / task: / planned, labels with the raw value in a title attribute', async () => {
  const files = { ...fixtureFiles(), [lotPath(2)]: lotText({ header: header(2, { depends_on: '[app-01]', status: 'planned' }), title: '# Lot app-02 — Sample' }) };
  await withServer(files, async ({ get }) => {
    for (const path of ['/', '/lot/app-01', '/lot/app-02', '/lot/app-05', '/graph']) {
      const text = visibleText((await get(path)).text);
      for (const word of [/\byes\b/, /\bno\b/, /\btask :/, /\btask:/, /\bplanned\b/, /\bin_progress\b/, /\bon_hold\b/, /\bcancelled\b/, /\bready\b/]) {
        assert.ok(!word.test(text), `${path} shows ${word}`);
      }
    }
    const lot = (await get('/lot/app-01')).text;
    assert.match(lot, /<td title="\?">\?<\/td>/);
    assert.deepEqual([vocab.ui.inMainLabels.yes, vocab.ui.inMainLabels.no], ['oui', 'non']);
    assert.match(lot, /type : question[^<]*tâche : lot/);
    assert.match(lot, /<span class="badge st-in_progress" title="in_progress">en cours<\/span>/);
    assert.match(lot, /<span title="todo">à faire<\/span>/);
    assert.match((await get('/lot/app-02')).text, /title="planned">prévu</);
  });
});

test('titles render inline markdown, escaped first: backticks become code', async () => {
  const files = { [lotPath(1)]: lotText({ header: header(1, { title: 'Lot with `pm check` <b>' }), tasks: '### [ ] T1 — Reader and `pm check` <i>\n', questions: '### Q1 — About `code` <u>\nType : question · Tâche : T1\nRecommandation : x\n', title: '# Lot app-01 — Sample' }) };
  await withServer(files, async ({ get }) => {
    const lot = (await get('/lot/app-01')).text;
    assert.match(lot, /<summary>Reader and <code>pm check<\/code> &lt;i&gt;<\/summary>/);
    assert.match(lot, /About <code>code<\/code> &lt;u&gt;/);
    assert.match(lot, /<h1>app-01 — Lot with <code>pm check<\/code> &lt;b&gt;<\/h1>/);
    assert.ok(!lot.includes('`'.concat('pm check')) || lot.includes('<code>'));
    assert.match((await get('/')).text, /About <code>code<\/code> &lt;u&gt;/);
  });
});

test('markdown: a protocol-relative link is not turned into a link', () => {
  const html = renderMarkdown('[x](//evil.example/x) [ok](/lot/app-01)');
  assert.ok(!html.includes('href="//evil.example'), html);
  assert.ok(html.includes('href="/lot/app-01"'), html);
});

const rawGet = (port, path, host) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, headers: { host } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  req.on('error', reject);
  req.end();
});

test('http: a foreign Host header is refused (403), localhost and 127.0.0.1 are served', async () => {
  await withServer(fixtureFiles(), async ({ running }) => {
    const p = running.port;
    assert.equal(await rawGet(p, '/', 'evil.example'), 403);
    assert.equal(await rawGet(p, '/', `evil.example:${p}`), 403);
    assert.equal(await rawGet(p, '/', `127.0.0.1:${p}`), 200);
    assert.equal(await rawGet(p, '/', `localhost:${p}`), 200);
  });
});

test('http: a malformed percent-escape answers 400, not 500', async () => {
  await withServer(fixtureFiles(), async ({ get }) => {
    assert.equal((await get('/lot/%E0%A4%A')).status, 400);
    assert.equal((await get('/raw/%E0%A4%A')).status, 400);
  });
});

test('ideas page: every idea grouped by status, retained linked to its lot, dismissed and done folded', async () => {
  await withServer(fixtureFiles(), async ({ get }) => {
    const { status, text } = await get('/ideas');
    assert.equal(status, 200);
    assert.match(text, /<h1>Toutes les idées \(5\)<\/h1>/);
    const at = (id) => text.indexOf(`<section id="ideas-${id}">`);
    const order = ['proposed', 'toStudy', 'retained', 'dismissed', 'done'].map(at);
    assert.ok(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), `order ${order}`);
    const part = (from, to) => text.slice(at(from), to ? at(to) : text.indexOf('</main>'));
    assert.match(part('proposed', 'toStudy'), /#1<\/strong> Proposed idea[\s\S]*2026-12-13[\s\S]*Idea text\./);
    assert.match(part('toStudy', 'retained'), /#2<\/strong> Studied idea/);
    assert.match(part('retained', 'dismissed'), /#3<\/strong> Retained <code>idea<\/code>[\s\S]*<a href="\/lot\/app-03">app-03<\/a>[\s\S]*<strong>text<\/strong>/);
    assert.match(part('dismissed', 'done'), /<details><summary>écartée \(1\)<\/summary>[\s\S]*#4/);
    assert.match(part('done'), /<details><summary>réalisée \(1\)<\/summary>[\s\S]*#5/);
    assert.equal((await get('/ideas', { method: 'POST' })).status, 405);
  });
});

test('home: the machines, what they do, what is left by hand and the state of main', async () => {
  const now = new Date().toISOString();
  const json = JSON.stringify;
  const status = { seenAt: now, state: 'running', info: '', detail: '', manual: ['loginSoon'], current: { order: '2026-12-27-1', lots: ['app-03'], startedAt: now }, handled: [{ order: '2026-12-26-1', lots: ['app-05'], result: 'questions', at: now, note: 'a <b>note</b>' }] };
  const files = {
    ...fixtureFiles(),
    'assets/machines/desk.md': machineText(),
    'assets/ongoing/orders/desk-claude-1.json': json({ orders: [{ id: '2026-12-27-1', lots: ['app-03'], resume: false }, { id: '2026-12-27-2', lots: ['app-06'], resume: false }] }),
    'assets/ongoing/orders/desk-vibe-1.json': json({ orders: [] }),
    'assets/ongoing/status/desk-claude-1.json': json(status),
    'assets/ongoing/status/desk-claude-2.json': json({ ...status, seenAt: '2026-12-01T00:00:00.000Z', manual: [], current: null, state: 'idle', handled: [] }),
    'assets/ongoing/manual.json': json({ tasks: [{ machine: 'desk', since: '2026-12-27', text: 'Plug the **power**' }] }),
    'assets/ongoing/main.json': json({ sha: 'abc1234', at: now, result: 'red', reds: 2, failed: ['smoke'] }),
  };
  await withServer(files, async ({ get }) => {
    const { text } = await get('/');
    const section = text.slice(text.indexOf('id="machines"'), text.indexOf('id="waiting"'));
    const { states, results } = vocab.ui.machines;
    for (const word of [states.running, states.offline, states.never, results.questions, vocab.ui.mainFrozen, vocab.ui.byHand, 'Plug the <strong>power</strong>', 'desk-claude-1', 'smoke', '/lot/app-06']) assert.ok(section.includes(word), word);
    assert.ok(section.includes('a &lt;b&gt;note') && !section.includes('<b>note'));
  });
});
