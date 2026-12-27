// The calendar and the trips: time zones, clock changes, holidays, common slots, and what is never read nor written.
process.env.TZ = 'Europe/Paris';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { openCalendar, startsOf } from '../../kit/tools/agenda/calendar.mjs';
import { COMMANDS } from '../../kit/tools/agenda/run.mjs';
import { daysBetween, inZone, instant } from '../../kit/tools/agenda/time.mjs';
import { startServer } from '../../kit/tools/pm/web/server.mjs';
import { checkFiles, errorsOf, makeGitRepo, runGit } from './helpers.mjs';

const card = (name, title, more, checked = 'checked: 2026-01-01\n') => `---\nname: ${name}\ntitle: ${title}\n${more}${checked}---\nTexte <b>.\n`;
const P = (kind, name) => `assets/cards/${kind}/${name}.md`;
const TRIP = 'site: tokyo\nstart: 2026-03-02\nend: 2026-03-04\nstatus: proposed\npeople: [sam, robin]\n';
const FILES = {
  [P('sites', 'lyon')]: card('lyon', 'Lyon', 'timezone: Europe/Paris\nholidays: [2026-05-01 Fête du Travail]\n'),
  [P('sites', 'tokyo')]: card('tokyo', 'Tokyo', 'timezone: Asia/Tokyo\nhours: 10:00-17:00\nholidays: [2026-03-03 Jour férié]\naliases: [TYO]\n'),
  [P('people', 'alex')]: card('alex', 'Alex', 'email: PO@example.com\nsite: Lyon\n'),
  [P('people', 'sam')]: card('sam', 'Sam', 'role: Dev\nemail: sam@example.com\nsite: tyo\nreports_to: alex\n'),
  [P('people', 'robin')]: card('robin', 'Robin', 'email: robin@example.com\nsite: Lyon\nreports_to: alex\n'),
  [P('people', 'kim')]: card('kim', 'Kim', 'site: Oslo\n'),
  [P('trips', 'march')]: card('march', 'Tokyo en mars', TRIP, ''),
  'assets/ACTIONS.md': '# Actions\n\n### A1 — Relire\nDate : 2026-01-05 · Statut : à faire · Responsable : Sam · Échéance : 2026-03-10\n',
};
const errors = (path, text) => errorsOf(checkFiles({ ...FILES, [path]: text })).join('\n');

test('agenda: the cards of sites and trips are checked', () => {
  assert.deepEqual(errorsOf(checkFiles(FILES)), []);
  const site = (more) => errors(P('sites', 'lyon'), card('lyon', 'Lyon', more));
  assert.match(site(''), /missing front matter key: timezone/);
  assert.match(site('timezone: Paris\n'), /unknown time zone/);
  assert.match(site('timezone: Europe/Paris\nhours: 9-18\n'), /hours must be like/);
  assert.match(site('timezone: Europe/Paris\nhours: 18:00-09:00\n'), /hours must be like/);
  assert.match(site('timezone: Europe/Paris\ndays: [monday]\n'), /a day is one of/);
  assert.match(site('timezone: Europe/Paris\nholidays: [2026-02-30 x]\n'), /a holiday is written/);
  const trip = (from, to) => errors(P('trips', 'march'), card('march', 'T', TRIP.replace(from, to), ''));
  assert.match(trip('site: tokyo', 'site: oslo'), /unknown site oslo/);
  assert.match(trip('end: 2026-03-04', 'end: 2026-03-01'), /before the start/);
  assert.match(trip('end: 2026-03-04', 'end: 2026-05-04'), /31 days at most/);
  assert.match(trip('proposed', 'maybe'), /status must be one of/);
  assert.match(trip('end: 2026-03-04\n', ''), /missing front matter key: end/);
});

test('agenda: hours in a time zone, also around a clock change', () => {
  for (const [day, time, zone, utc] of [['2026-03-02', '10:00', 'Asia/Tokyo', '01:00'], ['2026-03-28', '09:00', 'Europe/Paris', '08:00'], ['2026-03-30', '09:00', 'Europe/Paris', '07:00'], ['2026-03-02', '09:00', 'Asia/Kolkata', '03:30']]) {
    assert.equal(new Date(instant(day, time, zone)).toISOString(), `${day}T${utc}:00.000Z`);
    assert.deepEqual(inZone(instant(day, time, zone), zone), { day, time });
  }
  assert.deepEqual(startsOf(daysBetween('2026-03-27', '2026-04-01')), ['2026-03-27', '2026-03-30'], 'a new start after the clock change');
  assert.deepEqual(startsOf(daysBetween('2026-05-01', '2026-06-02')), ['2026-05-01', '2026-05-29'], '28 days at most');
});

function office(t, calendar) {
  const repo = makeGitRepo(FILES);
  t.after(() => repo.cleanup());
  writeFileSync(join(repo.base, 'calendar.json'), JSON.stringify({ own: [], ...calendar }));
  const said = [];
  const run = (command, args = [], values = {}, ...flags) => {
    said.length = 0;
    COMMANDS[command]({ root: repo.root, args, values, flags: new Set(flags), now: new Date(2026, 1, 27, 9), out: (l) => said.push(l), calendar: openCalendar({ transport: 'folder', folder: repo.base }) });
    return said.join('\n');
  };
  return { repo, run };
}
const range = (from, to = from) => ({ from, to });

test('agenda: free slots of each and together, in the hours of each site', (t) => {
  const { repo, run } = office(t, { people: {
    'po@example.com': { '2026-03-02': [['09:00', '10:15', 2]], '2026-03-05': [['00:00', '24:00', 4]], '2026-03-30': [['09:00', '12:00', 1]] },
    'sam@example.com': { '2026-03-02': [['02:00', '04:00', 2]] },
    'robin@example.com': { '2026-03-02': [['11:00', '12:00', 2], ['14:00', '14:30', 2]], '2026-03-05': [['00:00', '24:00', 3]] },
  } });
  const two = run('free', ['Robin'], range('2026-03-02'));
  assert.match(two, /mon 2026-03-02\n {2}you: 10:30-18:00\n {2}Robin: 09:00-11:00, 12:00-14:00, 14:30-18:00\n {2}=> together: 10:30-11:00, 12:00-14:00, 14:30-18:00/);
  assert.match(run('free', ['Robin'], { ...range('2026-03-02'), minutes: '60' }), /together: 12:00-14:00, 14:30-18:00/);
  assert.match(run('free', ['sam'], range('2026-03-02')), /Sam: 04:00-09:00\n {2}=> together: none/, 'Tokyo ends when Paris starts');
  assert.match(run('free', ['sam'], range('2026-03-03')), /Sam: public holiday \(Jour férié\)/);
  const away = run('free', ['robin'], range('2026-03-05'));
  assert.match(away, /you: 09:00-18:00\n {2}Robin: away\n {2}=> together: none/, 'working elsewhere is free; away has no reason');
  assert.match(run('free', ['robin'], range('2026-03-28', '2026-03-30')), /18:00, .*\n\nmon 2026-03-30\n {2}you: 12:00-18:00|mon 2026-03-30\n {2}you: 12:00-18:00/, 'after the clock change');
  assert.ok(!/sat 2026-03-28/.test(run('free', ['robin'], range('2026-03-28', '2026-03-30'))));
  assert.match(run('free', [], range('2026-03-02'), 'reports', 'without-me'), /Robin:[\s\S]*Sam:|Sam:[\s\S]*Robin:/);
  assert.throws(() => run('free', ['nobody']), /unknown person/);
  assert.throws(() => run('free', []), /at least one person/);
  assert.throws(() => run('free', ['sam'], range('2026-03-02', '2026-06-02')), /31 days at most/);
  assert.throws(() => run('free', ['sam'], { minutes: '0' }), /--minutes/);
  assert.equal(runGit(repo.root, ['status', '--porcelain']), '', 'nothing is written');
});

test('agenda: what is not known is said, never taken for free', (t) => {
  const { run } = office(t, { people: { 'po@example.com': {} } });
  const text = run('free', ['kim', 'robin'], range('2026-03-02'));
  assert.match(text, /! Kim: no `email`/);
  assert.match(text, /! Kim: no site card for "Oslo"/);
  assert.match(text, /! Robin: the calendar cannot be read \(unknown address\)/);
  assert.match(text, /Robin: unknown\n {2}=> together: cannot be told/);
  assert.match(run('free', ['robin'], range('2027-03-01')), /! Lyon: no public holiday written for 2027/);
});

test('agenda: a trip, at the hours of the site; a private appointment stays private', (t) => {
  const { run } = office(t, {
    own: [{ start: '2026-03-02T09:00', end: '2026-03-02T10:00', allDay: false, busy: 2, private: false, subject: 'Point', place: 'Salle 1' }, { start: '2026-03-02T12:00', end: '2026-03-02T13:00', allDay: false, busy: 2, private: true, subject: '', place: '' }],
    people: { 'po@example.com': {}, 'sam@example.com': { '2026-03-02': [['03:00', '04:00', 2]] }, 'robin@example.com': {} },
  });
  const text = run('trip', ['march']);
  assert.match(text, /# Tokyo en mars: Tokyo, 2026-03-02 to 2026-03-04 \(proposed\)/);
  assert.match(text, /! Robin does not work at Tokyo/);
  assert.match(text, /Hours in Asia\/Tokyo/);
  assert.match(text, /you: 10:00-17:00\n {2}Sam: 10:00-11:00, 12:00-17:00/);
  assert.match(text, /tue 2026-03-03\n {2}you: public holiday/);
  assert.match(text, /- Sam \(Dev\): \n {4}A1 Relire \(2026-03-10\)\n- Robin: nothing open/);
  assert.match(run('show', [], range('2026-03-02')), /mon 2026-03-02 09:00-10:00 Point @ Salle 1\nmon 2026-03-02 12:00-13:00 \(private\)/);
  assert.match(run('check'), /the calendar is read/);
  assert.throws(() => run('trip', ['nowhere']), /unknown trip/);
});

test('agenda: the code can only read', () => {
  const dir = new URL('../../kit/tools/agenda/', import.meta.url);
  for (const file of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(file, dir), 'utf8'), /\.(?:Send|Save|Delete|Move|Respond)\(|CreateItem|writeFile/, file);
  assert.match(readFileSync(new URL('outlook.ps1', dir), 'utf8'), /^[\x00-\x7f]*$/);
});

test('agenda: the page shows the trips to come and links the sites', async () => {
  const repo = makeGitRepo({ ...FILES, [P('trips', 'march')]: card('march', 'Tokyo <b>', TRIP.replaceAll('2026-03', '2999-03'), ''), [P('trips', 'old')]: card('old', 'Ancien', TRIP, '') });
  const running = await startServer({ root: repo.root, ref: 'origin/main', port: 0, fetch: false });
  const get = async (path) => (await fetch(`http://127.0.0.1:${running.port}${path}`)).text();
  try {
    const home = await get('/');
    assert.ok(home.includes('Déplacements à venir') && home.includes('Tokyo &lt;b&gt;') && home.includes('proposé') && !home.includes('Ancien'));
    assert.ok((await get('/directory/person/sam')).includes('/directory/site/tokyo'));
    const site = await get('/directory/site/tokyo');
    assert.ok(site.includes('/directory/person/sam') && site.includes('/directory/trip/march') && !site.includes('/directory/person/robin'));
    assert.ok(!(await get('/directory/trip/march')).includes('à revoir'));
  } finally { await running.close(); repo.cleanup(); }
});
