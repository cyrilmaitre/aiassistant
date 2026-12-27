// What this computer remembers of the mails, in the data folder and never in git: the messages taken, the digests sent.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function openStore(root) {
  const file = (folder, name) => join(root, folder, `${name}.json`);
  const read = (folder, name) => (existsSync(file(folder, name)) ? JSON.parse(readFileSync(file(folder, name), 'utf8')) : null);
  const write = (folder, name, value) => { mkdirSync(join(root, folder), { recursive: true }); writeFileSync(file(folder, name), `${JSON.stringify(value, null, 1)}\n`); };
  const all = (folder) => (existsSync(join(root, folder)) ? readdirSync(join(root, folder)).filter((f) => f.endsWith('.json')).map((f) => read(folder, f.slice(0, -5))) : []);
  return {
    message: (key) => (/^m-[0-9a-f]{8}$/.test(key) ? read('messages', key) : null),
    saveMessage: (m) => write('messages', m.key, m),
    messages: () => all('messages').sort((a, b) => (a.receivedAt ?? '').localeCompare(b.receivedAt ?? '')),
    digest: (id) => read('digests', id),
    saveDigest: (d) => write('digests', d.id, d),
    state: () => read('.', 'state') ?? {},
    saveState: (s) => write('.', 'state', s),
    /** Forgets the text of the messages done for more than `days`; their key stays, so that they are not taken twice. */
    forget(days, now) {
      const limit = now.getTime() - days * 86400000;
      for (const m of all('messages')) if (m.state === 'done' && m.body !== undefined && Date.parse(m.doneAt) < limit) write('messages', m.key, { key: m.key, kind: m.kind, state: 'done', receivedAt: m.receivedAt, doneAt: m.doneAt });
    },
  };
}
