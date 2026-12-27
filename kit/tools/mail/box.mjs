// The mailbox behind three actions, and no more: read, write to the PO, prepare a draft reply. Nothing here can send a
// message to anybody else. `outlook`: the Outlook application of this Windows computer; `folder`: JSON files, for the tests.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Hex } from '../pm/answers-format.mjs';
import { PmError } from '../pm/pmerror.mjs';

const SCRIPT = fileURLToPath(new URL('./outlook.ps1', import.meta.url));

/** Messages: { id, entryId, place: "inbox"|"requests", fromName, fromAddress, internal, subject, receivedAt, body }. */
function outlookBox(mail, tmp, command = process.env.AIASSISTANT_POWERSHELL || 'powershell.exe') {
  const run = (action, input) => {
    mkdirSync(tmp, { recursive: true });
    const name = join(tmp, `outlook-${process.pid}`);
    const [data, out] = [`${name}-in.json`, `${name}-out.json`];
    writeFileSync(data, JSON.stringify({ ...input, me: mail.me }));
    try {
      const r = spawnSync(command, ['-NoProfile', '-NonInteractive', '-File', SCRIPT, '-Action', action, '-Data', data, '-Out', out], { encoding: 'utf8', timeout: 120000, windowsHide: true });
      if (r.error || r.status !== 0) throw new PmError(`Outlook: ${r.error?.message ?? (r.stderr || r.stdout || '').trim().split('\n').slice(0, 3).join(' ')}`);
      return JSON.parse(readFileSync(out, 'utf8').replace(/^\ufeff/, ''));
    } finally { for (const f of [data, out]) rmSync(f, { force: true }); }
  };
  return {
    read: ({ subjects, since }) => run('read', { subjects, since: since.toISOString(), requests: mail.requests }).messages,
    sendToMe: ({ subject, html }) => { run('sendToMe', { subject, html }); },
    draftReply: ({ entryId, html }) => { run('draftReply', { entryId, html }); },
  };
}

function folderBox(mail) {
  const dir = (name) => join(mail.folder, name);
  const put = (name, value) => { mkdirSync(dir(name), { recursive: true }); writeFileSync(join(dir(name), `${String(readdirSync(dir(name)).length + 1).padStart(3, '0')}.json`), JSON.stringify(value, null, 1)); };
  const list = (place) => (existsSync(dir(place)) ? readdirSync(dir(place)).sort().map((f) => ({ place, entryId: `${place}/${f}`, ...JSON.parse(readFileSync(join(dir(place), f), 'utf8')) })) : []);
  return {
    read: ({ subjects }) => [...list('inbox').filter((m) => new RegExp(subjects, 'i').test(m.subject)), ...list('requests')],
    sendToMe: ({ subject, html }) => put('sent', { to: mail.me, subject, html }),
    draftReply: ({ entryId, html }) => put('drafts', { entryId, html }),
  };
}

export const openBox = (mail, tmp) => (mail.transport === 'folder' ? folderBox(mail) : outlookBox(mail, tmp));
export const keyOf = (id) => `m-${sha256Hex(id).slice(0, 8)}`;
