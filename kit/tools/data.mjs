#!/usr/bin/env node
// The data folder of the agents: captures, logs, runs and temporary files of the lots, in one place beside the
// repository, `<main checkout>-data/<lot id>/<kind>/`, the same on every machine. Usage:
//   node tools/data.mjs path <lot id> <captures|logs|runs|tmp>   create the folder and print its path
//   node tools/data.mjs clean [--dry-run]                        delete what is older than `keepDataDays` (end of a lot)
// Nothing there is kept for good: what matters is committed.
import { clean, dataDir, DataError, pathOf } from './agents/dataFolder.mjs';

const USAGE = 'usage: node tools/data.mjs path <lot id> <captures|logs|runs|tmp> | clean [--dry-run]';

function main([command, ...args]) {
  const data = dataDir();
  if (command === 'path' && args.length === 2) { console.log(pathOf(data, ...args)); return 0; }
  if (command !== 'clean' || args.some((a) => a !== '--dry-run')) throw new DataError(USAGE);
  const dryRun = args.includes('--dry-run');
  const { removed, failed } = clean({ data, dryRun });
  for (const path of removed) console.log(`${dryRun ? 'would delete' : 'deleted'}: ${path}`);
  for (const reason of failed) console.error(`not done: ${reason}`);
  console.log(`${data}: ${removed.length} deleted, ${failed.length} failed`);
  return failed.length > 0 ? 1 : 0;
}

try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
  if (!(e instanceof DataError)) throw e;
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
