// Reads what the PO wrote or dictated in answer to a digest: "1 A, 2 B, for the 3 wait until Monday".
// Careful on purpose: what has two readings is given back as `unsure`, with its text, and is never turned into an answer.

const LEAD = '(?:(?:et|puis|pour|la|le|question|numéro|num|point|and|then|for|the|number|no|n°)\\s+)*';
const ANSWER_LETTER = '\\s*[,.:)\\-]*\\s*([a-hà])(?=$|[\\s,;.!])';

const SIGNATURE = /^\s*(?:-- ?$|(?:Envoyé (?:de|depuis)|Sent from|Obtenir|Télécharge[rz]|Get)\b.*\b(?:iPhone|iPad|Outlook|iOS|Android|mobile)\b)/i;
const QUOTE = [/^\s*-{3,}.*(?:Message|Mail).*-{3,}\s*$/i, /^\s*_{10,}\s*$/, /^\s*>/, /^\s*\**(?:De|From)\s*:\**\s*\S/i, /^\s*(?:Le|On)\s.{6,}(?:a écrit|wrote)\s*:\s*$/i];

/** What was written above the quoted message and the signature. `marker`: the line the digest starts with. */
export function ownText(body, marker) {
  const lines = String(body).replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, '').split('\n');
  const end = lines.findIndex((l) => l.includes(marker) || SIGNATURE.test(l) || QUOTE.some((re) => re.test(l)));
  return lines.slice(0, end === -1 ? lines.length : end).join('\n').trim();
}

const numberOf = (text, words) => (/^\d/.test(text) ? Number(text) : words[text.toLowerCase()] ?? null);

/** Where an answer may start: a number after a separator, or a number with a single letter ("… 2 B 3 …"). */
function startsOf(text, words) {
  const number = `(\\d{1,3}|${Object.keys(words).join('|')})`;
  const letter = new RegExp(ANSWER_LETTER, 'iy');
  const found = [];
  const scan = new RegExp(`(^|[\\n,;.!]|\\s)\\s*(${LEAD})${number}(?=$|[\\s,.:)\\-]|[a-hà](?:$|[\\s,;.!]))`, 'gi');
  for (let m = scan.exec(text); m; m = scan.exec(text)) {
    scan.lastIndex = m.index + m[0].length;
    letter.lastIndex = scan.lastIndex;
    const chosen = letter.exec(text);
    const separated = m[1] !== '' ? !/^[^\S\n]$/.test(m[1]) : true;
    const previous = found.at(-1);
    const afterLetter = previous?.letter && text.slice(previous.end, m.index).trim() === '';
    const digits = /^\d/.test(m[3]);
    // "a" after a number is often a word ("3 a revoir"): alone it needs what follows to be an end or another answer.
    const rest = chosen ? text.slice(letter.lastIndex) : '';
    const alone = chosen && (/^\s*(?:$|[\n,;.!])/.test(rest) || new RegExp(`^\\s+${LEAD}${number}(?=$|[\\s,.:)\\-]|[a-hà]\\b)`, 'i').test(rest));
    if (!(alone || separated || afterLetter)) continue;
    found.push({ at: m.index + m[1].length, end: alone ? letter.lastIndex : scan.lastIndex, n: numberOf(m[3], words), digits, letter: alone ? chosen[1].toUpperCase().replace('À', 'A') : null, newLine: m[1] === '' || m[1] === '\n' });
    scan.lastIndex = found.at(-1).end;
  }
  return found;
}

const clean = (text) => text.replace(/^[\s,;:.)\-]+/, '').replace(/[\s,;]+$/, '');

/**
 * `entries`: the numbered entries of the digest [{ n, choices: [{ letter, label, text }] }]; `words`: { "one": 1, … }.
 * Returns { answers: [{ n, text }], unsure: [{ text, why }], other }: `other` is what stands before the first number.
 */
export function readReply(text, entries, words = {}) {
  const starts = startsOf(text, words);
  const answers = [];
  const unsure = [];
  const other = clean(text.slice(0, starts[0]?.at ?? text.length));
  let last = 0;
  starts.forEach((s, i) => {
    const raw = text.slice(s.at, starts[i + 1]?.at ?? text.length).trim();
    const comment = clean(text.slice(s.end, starts[i + 1]?.at ?? text.length));
    const doubt = (why) => unsure.push({ text: raw, why });
    const entry = entries.find((e) => e.n === s.n);
    if (!entry) return doubt(`there is no number ${s.n} in this mail`);
    if (!s.letter && !s.newLine && s.n <= last) return doubt(`${s.n} may be a part of the sentence before`);
    last = Math.max(last, s.n);
    if (s.letter) {
      const choice = entry.choices.find((c) => c.letter === s.letter);
      if (!choice) return doubt(`number ${s.n} has no choice ${s.letter}`);
      return answers.push({ n: s.n, text: comment ? `${choice.text}\n${comment}` : choice.text });
    }
    if (comment === '') return doubt(`number ${s.n} has no answer`);
    if (/^[a-hà](?:\s|')/i.test(comment)) return doubt('a choice, or the start of a sentence?');
    const label = entry.choices.find((c) => c.label.toLowerCase() === comment.toLowerCase().replace(/[.!]+$/, ''));
    if (!label && !s.digits) return doubt(`the number ${s.n}, or a word of the sentence?`);
    return answers.push({ n: s.n, text: label ? label.text : comment });
  });
  for (const n of new Set(answers.map((a) => a.n))) {
    const twice = answers.filter((a) => a.n === n);
    if (twice.length < 2) continue;
    for (const a of twice) { answers.splice(answers.indexOf(a), 1); unsure.push({ text: `${n} ${a.text}`, why: `number ${n} is answered twice` }); }
  }
  return { answers, unsure, other };
}
