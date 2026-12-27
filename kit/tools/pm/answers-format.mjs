// Block of PO answers and fingerprints.
// Plain JavaScript with no import: it runs in Node and in the browser (the PO page builds the same block).

const K = [];
const H0 = [];
(function initConstants() {
  let found = 0;
  for (let n = 2; found < 64; n += 1) {
    let prime = true;
    for (let d = 2; d * d <= n; d += 1) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (found < 8) H0.push((n ** 0.5 * 4294967296) | 0);
    K.push((n ** (1 / 3) * 4294967296) | 0);
    found += 1;
  }
})();

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

function compress(h, w) {
  for (let i = 16; i < 64; i += 1) {
    const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
    const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let [a, b, c, d, e, f, g, hh] = h;
  for (let i = 0; i < 64; i += 1) {
    const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
    const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
}

/** SHA-256 of a text (UTF-8), as lowercase hexadecimal. */
export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((bytes.length * 8) / 4294967296));
  view.setUint32(padded.length - 4, (bytes.length * 8) >>> 0);
  const h = H0.slice();
  const w = new Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(off + i * 4);
    compress(h, w);
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Source text normalised as spec section 9 says: LF line ends, trailing spaces removed. */
export function normalizeSource(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/** First 8 hexadecimal characters of the SHA-256 of the normalised source text. */
export function fingerprint(sourceText) {
  return sha256Hex(normalizeSource(sourceText)).slice(0, 8);
}

/**
 * Builds the block reader and writer for a vocabulary (`vocab.answers`).
 * An entry is { kind, target, fingerprint, text } with `kind` one of the keys of `words.kinds`.
 */
export function createBlockFormat(words) {
  const header = new RegExp(`^=== ${words.title} — (\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}) — (\\S+) (\\S+) ===$`);
  const footer = `=== ${words.end} ===`;
  const labelToKind = Object.fromEntries(Object.entries(words.kinds).map(([k, label]) => [label, k]));
  const noFingerprint = ['newIdea', 'newAction', 'remark'];

  function formatBlock({ date, ref, commit, entries }) {
    const out = [`=== ${words.title} — ${date} — ${ref} ${commit} ===`];
    for (const e of entries) {
      let line = `>>> ${words.kinds[e.kind]}`;
      if (e.target) line += ` ${e.target}`;
      if (e.fingerprint && !noFingerprint.includes(e.kind)) line += ` [${e.fingerprint}]`;
      out.push(line);
      for (const t of e.text.replace(/\r\n/g, '\n').split('\n')) out.push(t === '' ? '|' : `| ${t}`);
    }
    out.push(footer);
    return `${out.join('\n')}\n`;
  }

  function parseEntryHeader(line, lineNo, errors) {
    const m = /^>>> (\S+)(?: ([^\s\[\]]+))?(?: \[([0-9a-f]{8})\])?$/.exec(line);
    const kind = m ? labelToKind[m[1]] : undefined;
    if (!kind) {
      errors.push({ line: lineNo, message: `malformed entry header: ${line}` });
      return null;
    }
    return { kind, target: m[2] ?? null, fingerprint: m[3] ?? null, text: '', line: lineNo, lines: [] };
  }

  /** Parses a block. Returns { meta, entries, errors }; errors is empty when the block is well formed. */
  function parseBlock(text) {
    const errors = [];
    const entries = [];
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
    const meta = header.exec(lines[0] ?? '');
    if (!meta) errors.push({ line: 1, message: 'missing or malformed block header' });
    if (lines[lines.length - 1] !== footer) errors.push({ line: lines.length, message: 'missing block footer' });
    let current = null;
    for (let i = 1; i < lines.length - 1; i += 1) {
      const line = lines[i];
      if (line.startsWith('>>> ')) {
        current = parseEntryHeader(line, i + 1, errors);
        if (current) entries.push(current);
      } else if (line === '|' || line.startsWith('| ')) {
        if (current) current.lines.push(line === '|' ? '' : line.slice(2));
        else errors.push({ line: i + 1, message: 'text line before any entry' });
      } else {
        errors.push({ line: i + 1, message: `unrecognised line in block: ${line}` });
      }
    }
    for (const e of entries) { e.text = e.lines.join('\n'); delete e.lines; }
    return { meta: meta ? { date: meta[1], ref: meta[2], commit: meta[3] } : null, entries, errors };
  }

  return { formatBlock, parseBlock };
}
