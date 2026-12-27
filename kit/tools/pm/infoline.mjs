// Reader of the info line: `Key : value · Key : value`.

const KEY_SHAPE = /^\p{Lu}\p{L}*(?: \p{L}+){0,2}$/u;
const FIELD_SEPARATOR = ' · ';

/** True when the line starts like an info line (a short capitalised key, then " : "). */
export function looksLikeInfoLine(line) {
  const at = line.indexOf(' : ');
  return at > 0 && KEY_SHAPE.test(line.slice(0, at));
}

/**
 * Parses an info line against a map of allowed keys (printed key -> canonical key).
 * Returns { fields } with canonical keys; every problem is reported with file:line.
 */
export function parseInfoLine(line, keyMap, where, problems) {
  const fields = {};
  for (const part of line.trim().split(FIELD_SEPARATOR)) {
    const at = part.indexOf(' : ');
    if (at <= 0 || part.slice(at + 3).trim() === '') {
      problems.error(where.file, where.line, `malformed info field: ${part}`);
      continue;
    }
    const key = part.slice(0, at).trim();
    const canonical = keyMap[key];
    if (!canonical) {
      problems.error(where.file, where.line, `unknown info key: ${key}`);
    } else if (canonical in fields) {
      problems.error(where.file, where.line, `duplicate info key: ${key}`);
    } else {
      fields[canonical] = part.slice(at + 3).trim();
    }
  }
  return fields;
}
