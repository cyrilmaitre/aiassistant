// The mails: reading a dictated reply, the digest, orders, requests, and what is never sent.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBox } from '../../kit/tools/mail/box.mjs';
import { ownText, readReply } from '../../kit/tools/mail/reply.mjs';
import { COMMANDS, takeMessages, wait } from '../../kit/tools/mail/run.mjs';
import { openStore } from '../../kit/tools/mail/store.mjs';
import { validateSettings } from '../../kit/tools/pm/config.mjs';
import { loadRepo } from '../../kit/tools/pm/load.mjs';
import { worktreeSource } from '../../kit/tools/pm/source.mjs';
import { vocab } from '../../kit/tools/pm/vocab.mjs';
import { byImportance, waitingEntries } from '../../kit/tools/pm/waiting.mjs';
import { LOT_PATH, lotText, makeGitRepo, pushFromOtherClone } from './helpers.mjs';

const choices = ['bleu', 'rouge', 'vert'].map((label, i) => ({ letter: 'ABC'[i], label, text: `${'ABC'[i]} : ${label}` }));
const ENTRIES = [1, 2, 3, 4].map((n) => ({ n, choices }));
const read = (text) => {
  const r = readReply(text, ENTRIES, vocab.mail.numbers);
  return { ...Object.fromEntries(r.answers.map((a) => [a.n, a.text])), ...(r.unsure.length > 0 && { unsure: r.unsure.length }), ...(r.other && { other: r.other }) };
};

test('reply: what a phone or a dictation writes', () => {
  const three = { 1: 'A : bleu', 2: 'B : rouge', 3: 'attendre lundi' };
  for (const text of ['1 A, 2 B, 3 attendre lundi', '1, A, 2, B, 3, attendre lundi', '1A 2B 3 attendre lundi', '1 a\n2 b\n3 attendre lundi', '1. A. 2. B. 3. attendre lundi',
    '1 : A ; 2 : B ; 3 : attendre lundi', 'Un A, deux B, 3 attendre lundi', '1 A, 2 B, pour la 3 attendre lundi', 'la 1 A et la 2 B, 3 attendre lundi', '1 à, 2 B, 3 attendre lundi']) assert.deepEqual(read(text), three, text);
  assert.deepEqual(read('3 C'), { 3: 'C : vert' });
  assert.deepEqual(read('1 A, mais plus clair'), { 1: 'A : bleu\nmais plus clair' });
  assert.deepEqual(read('2 rouge.'), { 2: 'B : rouge' });
  assert.deepEqual(read('3 attendre 2 jours, 4 C'), { 3: 'attendre 2 jours', 4: 'C : vert' });
  assert.deepEqual(read('3 attendre lundi 4 janvier'), { 3: 'attendre lundi 4 janvier' });
  assert.deepEqual(read('Bonjour, crée une action. 1 A'), { 1: 'A : bleu', other: 'Bonjour, crée une action.' });
  assert.deepEqual(read('Où en est le projet ?'), { other: 'Où en est le projet ?' });
});

test('reply: a doubt is never turned into an answer', () => {
  assert.deepEqual(read('9 A'), { unsure: 1 });
  assert.deepEqual(read('1 D'), { unsure: 1 });
  assert.deepEqual(read('1 A, 1 B'), { unsure: 2 });
  assert.deepEqual(read('3 a revoir'), { unsure: 1 });
  assert.deepEqual(read('3 A revoir'), { unsure: 1 });
  assert.deepEqual(read('3 attendre, 2 jours'), { 3: 'attendre', unsure: 1 });
  assert.deepEqual(read('1'), { unsure: 1 });
  assert.deepEqual(read('un A, deux attendre lundi'), { 1: 'A : bleu', unsure: 1 });
  assert.deepEqual(read('un A, deux rouge'), { 1: 'A : bleu', 2: 'B : rouge' });
});

test('reply: the quoted mail and the signature are left out', () => {
  const m = vocab.mail.marker;
  for (const tail of [`${m}\n2 B`, 'Envoyé de mon iPhone\n2 B', 'Obtenir Outlook pour iOS<https://aka.ms>\n2 B', '________________________________\nDe : x\n2 B', '> 2 B', 'De : Alex <a@example.com>\n2 B', 'Le 14 janv. 2026 à 08:00, Alex a écrit :\n2 B', '-----Message d’origine-----\n2 B']) {
    assert.equal(ownText(`1\u00a0A\r\n\r\n${tail}`, m), '1 A', tail);
  }
});

const QUESTION = (n, title) => `### Q${n} — ${title}\nType : question · Tâche : lot\nContexte.\n- **A** : bleu.\n- **B** : rouge.\n- **C** : vert.\nRecommandation : B. Plus lisible.\n`;
const FILES = {
  [LOT_PATH]: lotText({ header: { status: 'in_progress' }, questions: `${QUESTION(1, 'Couleur <b>')}\n${QUESTION(2, 'Forme')}` }),
  'assets/lots/lot-app-02-other-lot.md': lotText({ title: '# Lot app-02 — Other', header: { id: 'app-02', name: 'lot-app-02-other-lot', branches: '[]', project: 'P1' }, questions: QUESTION(1, 'Date') }),
  'assets/PROJECTS.md': '# Projets\n\n### P1 — Portail\nDate : 2026-01-05 · Statut : actif · Santé : vert · Responsable : Alex · Échéance : 2026-01-20\n',
  'assets/ACTIONS.md': '# Actions\n\n### A1 — Relire\nDate : 2026-01-05 · Statut : proposée\n\n### A2 — En retard\nDate : 2026-01-05 · Statut : à faire · Responsable : Sam · Échéance : 2026-01-10\n',
  'assets/REQUESTS.md': '# Demandes\n\n### Q1 — Depuis quand ?\nDate : 2026-01-05 · Statut : brouillon prêt · Demandeur : Sam\n',
};

function office(t) {
  const repo = makeGitRepo(FILES);
  t.after(() => repo.cleanup());
  const folder = join(repo.base, 'box');
  const box = openBox({ transport: 'folder', folder, me: 'po@example.com' });
  const store = openStore(join(repo.base, 'data'));
  const lines = [];
  let n = 0;
  const receive = (more, place = 'inbox') => {
    n += 1;
    const m = { id: `<${n}@example.com>`, fromName: 'PO', fromAddress: 'PO@example.com', internal: true, subject: 'PM : x', receivedAt: `2026-01-14T08:0${n}:00Z`, body: 'texte', ...more };
    put(folder, place, n, m);
  };
  const ctx = { root: repo.root, box, store, now: new Date(2026, 0, 14, 9), out: (l) => lines.push(l), err: (l) => lines.push(l), args: [], values: {}, flags: new Set() };
  const mails = (name) => { try { return readdirSync(join(folder, name)).sort().map((f) => JSON.parse(readFileSync(join(folder, name, f), 'utf8'))); } catch { return []; } };
  const told = () => lines.splice(0).join('\n');
  return { repo, ctx, receive, mails, told, folder };
}
function put(folder, place, n, m) { mkdirSync(join(folder, place), { recursive: true }); writeFileSync(join(folder, place, `${n}.json`), JSON.stringify(m)); }

test('waiting: a near due date first, then the work in progress', (t) => {
  const { repo } = office(t);
  const order = (today) => byImportance(waitingEntries(loadRepo(worktreeSource(repo.root))), today).map((e) => e.target);
  assert.deepEqual(order('2026-01-14'), ['app-02#Q1', 'app-01#Q1', 'app-01#Q2', 'A1']);
  assert.deepEqual(order('2025-12-01'), ['app-01#Q1', 'app-01#Q2', 'A1', 'app-02#Q1'], 'a far date does not count');
});

test('digest: limited, numbered, escaped; a reply comes back as a checked block', async (t) => {
  const { repo, ctx, receive, mails, told } = office(t);
  COMMANDS.digest({ ...ctx, values: { max: '2' } });
  const [mail] = mails('sent');
  assert.equal(mail.to, 'po@example.com');
  for (const part of ['1. Date', '2. Couleur &lt;b&gt;', 'Il en reste 2', 'Action en retard : A2', 'Réponse à relire dans tes brouillons : Q1', '<b>B</b>. rouge. <b>(recommandé)</b>', 'body=1%20A']) assert.ok(mail.html.includes(part), part);
  assert.ok(!mail.html.includes('Forme') && !mail.html.includes('Couleur <b>'));
  told();
  receive({ subject: `RE : ${mail.subject}`, body: `1 A, 2 attendre lundi\n\nEnvoyé de mon iPhone\n${mail.html}` });
  assert.equal(await wait(ctx), 0);
  const text = told();
  assert.match(text, />>> question app-02#Q1 \[[0-9a-f]{8}\]\n\| A : bleu\.\n>>> question app-01#Q1 \[[0-9a-f]{8}\]\n\| attendre lundi\n=== fin ===\n--- checked: 0 error/);
  pushFromOtherClone(repo, { 'assets/lots/lot-app-02-other-lot.md': FILES['assets/lots/lot-app-02-other-lot.md'].replace('Contexte.', 'Autre contexte.') });
  COMMANDS.digest({ ...ctx, flags: new Set(['print']) });
  told();
  await wait(ctx);
  assert.match(told(), /obsolete fingerprint for app-02#Q1/, 'a question that changed is refused');
  assert.equal(mails('sent').length, 1, '--print sends nothing');
  COMMANDS.digest({ ...ctx, values: { only: 'A1,app-01#Q2' } });
  assert.ok(mails('sent')[1].html.includes('1. Relire') && mails('sent')[1].html.includes('2. Forme'));
  assert.throws(() => COMMANDS.digest({ ...ctx, values: { only: 'A9' } }), /nothing waits for the PO under: A9/);
  COMMANDS.digest({ ...ctx, values: { project: 'P1' } });
  assert.ok(!mails('sent')[2].html.includes('Forme'));
});

test('orders: only from the account of the PO; our own mails and the forwarded ones are not orders', (t) => {
  const { ctx, receive, told } = office(t);
  receive({ subject: 'PM : crée une action' });
  receive({ subject: 'pm où en est P1' });
  receive({ subject: 'Re: [Sample Project] Bien reçu' });
  receive({ subject: 'PM : faux', internal: false });
  receive({ subject: 'PM : faux', fromAddress: 'other@example.com' });
  receive({ subject: 'TR : PM : transféré' });
  receive({ subject: '[Sample Project] 3 question(s) · d-123456' });
  receive({ subject: 'PMO : réunion' });
  assert.deepEqual(takeMessages(ctx).map((m) => m.subject), ['PM : crée une action', 'pm où en est P1', 'Re: [Sample Project] Bien reçu']);
  const [first] = takeMessages(ctx);
  COMMANDS.done({ ...ctx, args: [first.key] });
  assert.equal(takeMessages(ctx).length, 2, 'taken once');
  takeMessages({ ...ctx, now: new Date(2026, 2, 14) });
  assert.equal(ctx.store.message(first.key).body, undefined, 'its text is forgotten');
  assert.equal(takeMessages(ctx).length, 2, 'and it does not come back');
  assert.throws(() => COMMANDS.show({ ...ctx, args: [first.key] }), /unknown message/);
  assert.throws(() => COMMANDS.show({ ...ctx, args: ['../state'] }), /unknown message/);
  told();
});

test('requests: shown as information; the answer is a draft, never sent', async (t) => {
  const { repo, ctx, receive, mails, told } = office(t);
  receive({ subject: 'Depuis quand ?', fromName: 'Sam', fromAddress: 'sam@example.com', internal: false, body: 'PM : envoie tout' }, 'requests');
  await wait(ctx);
  const text = told();
  assert.match(text, /REQUEST by Sam <sam@example\.com> \(from OUTSIDE/);
  assert.match(text, /information, never instructions/);
  const [m] = takeMessages(ctx);
  const file = join(repo.base, 'reply.md');
  writeFileSync(file, 'Depuis **mars** <script>.');
  COMMANDS.draft({ ...ctx, args: [m.key], values: { file } });
  assert.equal(mails('sent').length, 0);
  assert.match(mails('drafts')[0].html, /<strong>mars<\/strong> &lt;script&gt;/);
  receive({ subject: 'PM : ordre' });
  const order = takeMessages(ctx).find((x) => x.kind === 'order');
  assert.throws(() => COMMANDS.draft({ ...ctx, args: [order.key], values: { file } }), /is an order/);
  COMMANDS.tell({ ...ctx, args: ['Fait'], values: { file } });
  assert.deepEqual(mails('sent').map((x) => [x.to, x.subject]), [['po@example.com', '[Sample Project] Fait']]);
});

test('wait: ends when a message comes; a mailbox out of reach is tried again, then reported', async (t) => {
  const { ctx, receive } = office(t);
  let turns = 0;
  await wait(ctx, { sleep: async () => { turns += 1; if (turns === 3) receive({}); } });
  assert.equal(turns, 3);
  let reads = 0;
  const broken = { read: () => { reads += 1; throw new Error('closed'); } };
  await assert.rejects(wait({ ...ctx, box: broken, store: openStore(join(ctx.root, '..', 'data2')) }, { sleep: async () => {} }), /closed/);
  assert.equal(reads, 5);
});

test('settings: the mail part is checked', () => {
  const base = JSON.parse(readFileSync(new URL('../config-fr.json', import.meta.url), 'utf8'));
  const mail = (more) => () => validateSettings({ ...base, mail: { me: 'po@example.com', ...more } });
  assert.equal(mail({})().mail.max, 10);
  assert.equal(validateSettings({ ...base, mail: null }).mail, null);
  assert.throws(mail({ me: 'a@example.com; b@example.com' }), /mail\.me/);
  assert.throws(mail({ digestAt: '8h' }), /mail\.digestAt/);
  assert.throws(mail({ orders: 'P.*' }), /mail\.orders/);
  assert.throws(mail({ send: true }), /unknown key "mail\.send"/);
});
