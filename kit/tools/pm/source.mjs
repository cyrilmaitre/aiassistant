// File source abstraction: the lot and idea files come from the working tree or from a git ref.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listTreeFiles, showFile } from './git.mjs';

/** Reads from the working tree of `root`. */
export function worktreeSource(root) {
  return {
    label: 'working tree',
    ref: null,
    listFiles(dir) {
      const abs = join(root, dir);
      if (!existsSync(abs)) return [];
      return readdirSync(abs, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => `${dir}/${e.name}`)
        .sort();
    },
    readFile(path) {
      const abs = join(root, path);
      return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
    },
  };
}

/** Reads from a git ref (`git ls-tree` and `git show`), never from the working tree. */
export function gitSource(root, ref) {
  return {
    label: ref,
    ref,
    listFiles(dir) {
      return listTreeFiles(root, ref, dir).sort();
    },
    readFile(path) {
      return showFile(root, ref, path);
    },
  };
}

/** The source for an optional `--ref` option. */
export function makeSource(root, ref) {
  return ref ? gitSource(root, ref) : worktreeSource(root);
}
