// Next free numbers, looking at HEAD and every local and remote branch (numbers are never reused).
import { basename } from 'node:path';
import { DOCS } from './config.mjs';
import { isRegisterFile, KINDS } from './registers.mjs';
import { allBranchRefs, listTreeFiles, showFile } from './git.mjs';

export const LOTS_DIR = `${DOCS}/lots`;
export const FIXES_DIR = `${DOCS}/fixes`;

function searchedRefs(root) {
  return ['HEAD', ...allBranchRefs(root)];
}

/** Names of the files directly in `dir`, on every ref. */
export function fileNamesOnAllRefs(root, dir) {
  const names = new Set();
  for (const ref of searchedRefs(root)) {
    for (const path of listTreeFiles(root, ref, dir)) names.add(basename(path));
  }
  return names;
}

/** Highest index used by `type` ("app", "fix"...) and the names of its files; 0 when none. */
export function highestIndex(root, type) {
  const dir = type === 'fix' ? FIXES_DIR : LOTS_DIR;
  const pattern = new RegExp(type === 'fix' ? '^fix-(\\d+)-' : `^lot-${type}-(\\d+)-`);
  let highest = 0;
  for (const name of fileNamesOnAllRefs(root, dir)) {
    const m = pattern.exec(name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return highest;
}

const IDEA_NUMBER = /^(?:### (\d+) — |\|\s*(\d+)\s*\|)/gm;

/** Highest idea number in every idea file (new headings and old tables), on every ref. */
export const highestIdeaNumber = (root) => highestNumber(root, (p) => /^IDEAS.*\.md$/.test(basename(p)), IDEA_NUMBER);

/** Highest number of a kind of register entry, on every ref. */
export const highestItemNumber = (root, kind) => highestNumber(root, (p) => isRegisterFile(kind, p), new RegExp(`^### ${KINDS[kind].letter}(\\d+) — `, 'gm'));

function highestNumber(root, isFile, pattern) {
  let highest = 0;
  for (const ref of searchedRefs(root)) {
    const files = listTreeFiles(root, ref, DOCS).filter(isFile);
    for (const path of files) {
      const text = showFile(root, ref, path) ?? '';
      for (const m of text.matchAll(pattern)) highest = Math.max(highest, Number(m[1] ?? m[2]));
    }
  }
  return highest;
}

export function pad(index) {
  return String(index).padStart(2, '0');
}

/** Local date as YYYY-MM-DD (the PM tool works in the PO's time zone). */
export function localDate(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
