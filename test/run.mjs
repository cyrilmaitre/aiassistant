#!/usr/bin/env node
// Runs the tests of the kit: `node test/run.mjs [files…]`. The tools read their settings when they start: the tests give
// them test/config-fr.json (the format is the same in both languages; test/english.test.mjs covers the English one).
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const all = readdirSync(HERE, { recursive: true }).filter((f) => String(f).endsWith('.test.mjs')).map((f) => join(HERE, String(f))).sort();
const files = process.argv.slice(2);
const env = { ...process.env, AIASSISTANT_CONFIG: join(HERE, 'config-fr.json'), AIASSISTANT_REPO: '/work/sample' };
process.exitCode = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...(files.length > 0 ? files : all)], { stdio: 'inherit', env }).status ?? 1;
