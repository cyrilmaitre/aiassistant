// Rules on tasks: ids, end tasks last, and what each state requires.
import { infoLabel, isIsoDate, vocab } from '../vocab.mjs';
import { resolveRef } from './refs.mjs';

const COMMITS = /^[0-9a-f]{7,40}(?:, [0-9a-f]{7,40})*$/;

const STATE_KEYS = { x: 'done', '-': 'cancelled', '!': 'blocked', '>': 'moved' };

function checkEndTasksLast(lot, problems) {
  let endSeen = null;
  for (const task of lot.tasks) {
    if (task.id.startsWith('F')) endSeen = task;
    else if (endSeen) problems.error(lot.path, task.line, `task ${task.id} comes after the end task ${endSeen.id} (end tasks go last)`);
  }
}

function checkStateInfo(lot, task, byId, problems) {
  const key = STATE_KEYS[task.state];
  const at = task.infoLine ?? task.line;
  if (!key) return;
  const need = { label: infoLabel(vocab.taskInfoKeys, key) };
  const value = task.info[key];
  if (value === undefined) {
    problems.error(lot.path, at, `task ${task.id} is [${task.state}] and needs the info key "${need.label}"`);
    return;
  }
  if (task.state === 'x' && !isIsoDate(value)) problems.error(lot.path, at, `${need.label} is not an ISO date: ${value}`);
  if (task.state === '-' && !isIsoDate(value.slice(0, 10))) problems.error(lot.path, at, `${need.label} must start with an ISO date: ${value}`);
  if (task.state === '>') checkMoveTarget(lot, task, value, byId, problems);
}

function checkMoveTarget(lot, task, value, byId, problems) {
  const message = resolveRef(value, byId);
  if (message || !value.includes('#')) {
    problems.error(lot.path, task.infoLine ?? task.line, `task ${task.id}: moved target must be an existing task like app-06#T4 (${message ?? value})`);
  } else if (value === `${lot.header.id}#${task.id}`) {
    problems.error(lot.path, task.infoLine ?? task.line, `task ${task.id} is moved to itself`);
  }
}

function checkOtherInfo(lot, task, byId, problems) {
  const at = task.infoLine ?? task.line;
  const { waitsFor, commits, poTest } = task.info;
  if (waitsFor !== undefined) {
    const message = resolveRef(waitsFor, byId);
    if (message) problems.error(lot.path, at, `task ${task.id}: ${message}`);
  }
  if (commits !== undefined && !COMMITS.test(commits)) problems.error(lot.path, at, `commits must be hexadecimal ids separated by ", ": ${commits}`);
  if (poTest !== undefined && poTest !== vocab.poTestYes) problems.error(lot.path, at, `PO test marker must be "${vocab.poTestYes}": ${poTest}`);
}

/** Rules on the tasks of one lot. */
export function checkTasks(lot, byId, problems) {
  checkEndTasksLast(lot, problems);
  for (const task of lot.tasks) {
    checkStateInfo(lot, task, byId, problems);
    checkOtherInfo(lot, task, byId, problems);
  }
}
