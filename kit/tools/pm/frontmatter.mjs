// Strict reader of the front matter: a small subset of YAML (key: value, quoted string, [a, b] list).

export const HEADER_KEYS = {
  id: true, name: true, title: true, summary: true, type: true, status: true, po_test: true,
  owner: true, branches: true, depends_on: true, soft_depends_on: true, waits: true, adr: true,
  sources: true, aliases: true, created: true, done: true, priority: false, project: false,
};

/** Keys that a fix does not have to write. */
const OPTIONAL_FOR_FIX = ['adr', 'aliases'];

const BARE_WORD = /^[^\s"[\],#]+$/;
const LINE = /^([a-z_]+):[ \t]+(.*?)\s*$/;

function parseQuoted(text) {
  const m = /^"((?:[^"\\]|\\.)*)"$/.exec(text);
  return m ? m[1].replace(/\\(["\\])/g, '$1') : null;
}

function splitListItems(inner) {
  const items = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < inner.length; i += 1) {
    const c = inner[i];
    if (c === '\\' && quoted) { current += c + (inner[i + 1] ?? ''); i += 1; continue; }
    if (c === '"') quoted = !quoted;
    if (c === ',' && !quoted) { items.push(current.trim()); current = ''; } else current += c;
  }
  items.push(current.trim());
  return items;
}

function parseListItem(item) {
  if (item === '') return undefined;
  if (item.startsWith('"')) return parseQuoted(item) ?? undefined;
  return /[\[\]"]/.test(item) ? undefined : item;
}

/** Parses one value; returns a string, an array of strings, or undefined when malformed. */
export function parseValue(text) {
  if (text.startsWith('"')) return parseQuoted(text) ?? undefined;
  if (text.startsWith('[')) {
    if (!text.endsWith(']')) return undefined;
    const inner = text.slice(1, -1).trim();
    if (inner === '') return [];
    const items = splitListItems(inner).map(parseListItem);
    return items.includes(undefined) ? undefined : items;
  }
  return BARE_WORD.test(text) ? text : undefined;
}

/** Plain text (spaces allowed); it must not start like a quoted text or a list. */
function isPlainText(text) {
  return !/^["[]/.test(text);
}

function readLine(raw, lineNo, ctx) {
  const { data, lineOf, file, problems, keys } = ctx;
  if (raw.trim() === '') return problems.error(file, lineNo, 'blank line in front matter');
  if (raw.trimStart().startsWith('#')) return problems.error(file, lineNo, 'comment in front matter');
  const m = LINE.exec(raw);
  if (!m) return problems.error(file, lineNo, `unrecognised front matter line: ${raw}`);
  const [, key, text] = m;
  if (!(key in keys)) return problems.error(file, lineNo, `unknown front matter key: ${key}`);
  if (key in data) return problems.error(file, lineNo, `duplicate front matter key: ${key}`);
  let value = parseValue(text);
  if (value === undefined && isPlainText(text)) value = text;
  if (value === undefined) return problems.error(file, lineNo, `malformed value for ${key}: ${text}`);
  data[key] = value;
  lineOf[key] = lineNo;
  return undefined;
}

/**
 * Reads the front matter at the top of `lines`.
 * `keys` maps each allowed key to whether it is required (default: the lot header keys).
 * Returns { data, lineOf, endIndex } where endIndex is the index of the closing `---`, or null.
 */
export function readFrontMatter(lines, file, problems, kind = 'lot', keys = HEADER_KEYS) {
  if (lines[0] !== '---') {
    problems.error(file, 1, 'the file must start with a front matter block (---)');
    return null;
  }
  const end = lines.indexOf('---', 1);
  if (end === -1) {
    problems.error(file, 1, 'front matter is not closed (missing ---)');
    return null;
  }
  const ctx = { data: {}, lineOf: {}, file, problems, keys };
  for (let i = 1; i < end; i += 1) readLine(lines[i], i + 1, ctx);
  for (const [key, required] of Object.entries(keys)) {
    if (required && !(kind === 'fix' && OPTIONAL_FOR_FIX.includes(key)) && !(key in ctx.data)) problems.error(file, 1, `missing front matter key: ${key}`);
  }
  return { data: ctx.data, lineOf: ctx.lineOf, endIndex: end };
}
