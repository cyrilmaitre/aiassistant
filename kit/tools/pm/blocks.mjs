// Splits a zone of lines into `###` blocks.
import { headingIndexes } from './text.mjs';

const ANY_H3 = /^###(?!#)/;

/**
 * Finds the `###` blocks between line indexes `from` and `to` (excluded).
 * Returns { preamble: [from, firstStart), blocks: [{ start, end }] } with line indexes.
 */
export function splitBlocks(lines, mask, from, to) {
  const starts = headingIndexes(lines, mask, ANY_H3, from, to);
  const blocks = starts.map((start, i) => ({ start, end: i + 1 < starts.length ? starts[i + 1] : to }));
  return { preambleEnd: starts.length > 0 ? starts[0] : to, blocks };
}
