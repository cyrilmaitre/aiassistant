#!/usr/bin/env node
// The mailbox of the PO, for the main agent: orders and answers sent from a phone, and requests to look into. It writes to
// the PO only; for anybody else it prepares a draft. Settings: `mail` in aiassistant.json. Usage:
//   node tools/mail.mjs check                       reads the mailbox once, to try the settings; sends nothing
//   node tools/mail.mjs wait [--minutes <n>]        waits for a message, without any agent running, then prints what is open
//   node tools/mail.mjs list | show <message>       the open messages; one of them
//   node tools/mail.mjs digest [--max <n>] [--project P<n>] [--only <id>,<id>…] [--print]
//                                                   sends the PO the most important questions (--print: only shows the mail)
//   node tools/mail.mjs tell "<subject>" --file <text>     writes to the PO
//   node tools/mail.mjs draft <message> --file <text>      prepares the reply to a request, in the drafts of the mailbox
//   node tools/mail.mjs done <message>…             the message is dealt with
import { dataDir } from './agents/dataFolder.mjs';
import { openBox } from './mail/box.mjs';
import { COMMANDS } from './mail/run.mjs';
import { openStore } from './mail/store.mjs';
import { CODE_ROOT, settings } from './pm/config.mjs';
import { PmError } from './pm/pmerror.mjs';

const VALUES = ['minutes', 'max', 'project', 'only', 'file'];
const FLAGS = ['print'];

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
  if (!Object.hasOwn(COMMANDS, ctx.command ?? '')) throw new PmError(`usage: node tools/mail.mjs <${Object.keys(COMMANDS).join('|')}> (see the comment at the top of this file)`);
  if (!settings.mail) throw new PmError('the mails are off: add "mail" to aiassistant.json (see the skill `mail`)');
  // Outside the folders that `data.mjs clean` empties: a forgotten message would be taken a second time.
  const data = `${dataDir()}-mail`;
  process.exitCode = await COMMANDS[ctx.command]({ ...ctx, root: CODE_ROOT, box: openBox(settings.mail, data), store: openStore(data), now: new Date(), out: (l) => console.log(l), err: (l) => console.error(l) });
} catch (e) {
  if (!(e instanceof PmError) && e.code !== 'ENOENT') throw e;
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
