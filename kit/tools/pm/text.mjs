// Small text helpers shared by the readers.

export function splitLines(text) {
  return text.replace(/\r\n/g, '\n').split('\n');
}

/** For each line, true when it is a code fence line or inside a fenced block. */
export function fenceMask(lines) {
  const mask = [];
  let inside = false;
  for (const line of lines) {
    const isFence = /^\s*(```|~~~)/.test(line);
    mask.push(inside || isFence);
    if (isFence) inside = !inside;
  }
  return mask;
}

/** Index of each line (from `from` to `to`, excluded) matching `regex`, outside code fences. */
export function headingIndexes(lines, mask, regex, from, to) {
  const found = [];
  for (let i = from; i < to; i += 1) {
    if (!mask[i] && regex.test(lines[i])) found.push(i);
  }
  return found;
}

/** Joins lines, trimming trailing whitespace of each line and trailing blank lines. */
export function joinTrimmed(lines) {
  const out = lines.map((l) => l.replace(/\s+$/, ''));
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

export function isBlank(line) {
  return line.trim() === '';
}
