#!/usr/bin/env node
// The calendar of the PO and the free periods of other people, read from Outlook. It only reads: it creates no appointment and
// invites nobody. Of other people it reads free, busy or away, never a subject or a reason, and it keeps nothing.
// Settings: `mail` in aiassistant.json (the address of the PO). Usage:
//   node tools/agenda.mjs check                                   tries the access
//   node tools/agenda.mjs show [--from <date>] [--to <date>]      the appointments of the PO (7 days)
//   node tools/agenda.mjs free <person>… | --reports [--from <date>] [--to <date>] [--minutes <n>] [--without-me]
//                                                                 when each is free, and together (--reports: who reports to the PO)
//   node tools/agenda.mjs trip <name> [--minutes <n>]             a trip: holidays, who is there, free slots, open entries
import { COMMANDS } from './agenda/run.mjs';
import { openCalendar } from './agenda/calendar.mjs';
import { dataDir } from './agents/dataFolder.mjs';
import { CODE_ROOT, settings } from './pm/config.mjs';
import { PmError } from './pm/pmerror.mjs';

const VALUES = ['from', 'to', 'minutes'];
const FLAGS = ['reports', 'without-me'];

function parse([command, ...rest]) {
  const ctx = { command, args: [], values: {}, flags: new Set() };
  for (let i = 0; i < rest.length; i += 1) {
    const name = rest[i].startsWith('--') ? rest[i].slice(2) : null;
    if (name === null) ctx.args.push(rest[i]);
    else if (FLAGS.includes(name)) ctx.flags.add(name);
    else if (VALUES.includes(name) && rest[i + 1] !== undefined) { i += 1; ctx.values[name] = rest[i]; } else throw new PmError(`unknown option or missing value: ${rest[i]}`);
  }
  return ctx;
}

try {
  const ctx = parse(process.argv.slice(2));
  if (!Object.hasOwn(COMMANDS, ctx.command ?? '')) throw new PmError(`usage: node tools/agenda.mjs <${Object.keys(COMMANDS).join('|')}> (see the comment at the top of this file)`);
  if (!settings.mail) throw new PmError('the calendar uses the settings of the mails: add "mail": { "me": "<your address>" } to aiassistant.json');
  process.exitCode = COMMANDS[ctx.command]({ ...ctx, root: CODE_ROOT, calendar: openCalendar(settings.mail, `${dataDir()}-mail`), now: new Date(), out: (l) => console.log(l) });
} catch (e) {
  if (!(e instanceof PmError) && e.code !== 'ENOENT') throw e;
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
