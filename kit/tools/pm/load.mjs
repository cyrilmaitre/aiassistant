// Loads every lot and idea file of a source into the data model.
import { basename } from 'node:path';
import { DOCS } from './config.mjs';
import { readCards } from './cards.mjs';
import { readIdeaFile } from './ideas.mjs';
import { readLot } from './lot.mjs';
import { readMachines } from './machines.mjs';
import { readOngoing } from './ongoing.mjs';
import { Problems } from './problems.mjs';
import { readRegisters } from './registers.mjs';
import { readReports } from './reports.mjs';

export const LOTS_DIR = `${DOCS}/lots`;
export const FIXES_DIR = `${DOCS}/fixes`;
const NEW_LOT_NAME = /^lot-[a-z]+-\d/;
const NEW_FIX_NAME = /^fix-\d/;
const IDEA_FILE = /^IDEAS.*\.md$/;

/** A lot file directly in <docs>/lots whose name starts the new way (lot-<type>-<digits>). */
export function isNewLotName(fileName) {
  return NEW_LOT_NAME.test(fileName) && fileName.endsWith('.md');
}

function readItem(source, path, kind, problems) {
  const item = readLot(path, source.readFile(path) ?? '', problems, kind);
  item.fileName = basename(path).slice(0, -'.md'.length);
  return item;
}

/**
 * Reads all lot and idea files.
 * Returns { lots, oldLotFiles, ideaFiles, oldIdeaFiles, registers, cards, reports, machines, ongoing, problems } (reader problems only).
 */
export function loadRepo(source) {
  const problems = new Problems();
  const lots = [];
  const oldLotFiles = [];
  for (const path of source.listFiles(LOTS_DIR)) {
    const name = basename(path);
    if (!name.startsWith('lot-') || !name.endsWith('.md')) continue;
    if (!isNewLotName(name)) { oldLotFiles.push(path); continue; }
    lots.push(readItem(source, path, 'lot', problems));
  }
  for (const path of source.listFiles(FIXES_DIR)) {
    const name = basename(path);
    if (NEW_FIX_NAME.test(name) && name.endsWith('.md')) lots.push(readItem(source, path, 'fix', problems));
  }
  const ideaFiles = [];
  const oldIdeaFiles = [];
  for (const path of source.listFiles(DOCS)) {
    if (!IDEA_FILE.test(basename(path))) continue;
    const file = readIdeaFile(path, source.readFile(path) ?? '', problems);
    (file.format === 'old' ? oldIdeaFiles : ideaFiles).push(file.format === 'old' ? path : file);
  }
  return { lots, oldLotFiles, ideaFiles, oldIdeaFiles, registers: readRegisters(source, problems), cards: readCards(source), reports: readReports(source), machines: readMachines(source), ongoing: readOngoing(source), problems };
}
