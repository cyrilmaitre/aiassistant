// The work in progress on the machines: <docs>/ongoing/orders/<slot>.json (written by the PM session only)
// and <docs>/ongoing/status/<slot>.json (written by the machine of the slot only). A slot is one place for a session:
// <machine>-<agent>-<index>, e.g. desk-claude-1. Beside them: manual.json (what the PO does by hand, written by the PM
// session) and main.json (the last full review of main, written by `dispatch report`).
// Both are data: nothing in them is ever run. Read and checked by `pm check`, used by tools/dispatch.mjs.
import { basename } from 'node:path';
import { AGENT_NAMES as AGENTS, DOCS, settings } from './config.mjs';
import { findSecrets } from './secrets.mjs';

const MACHINES_DIR = `${DOCS}/machines`;
export const ORDERS_DIR = `${DOCS}/ongoing/orders`;
export const STATUS_DIR = `${DOCS}/ongoing/status`;
export const MANUAL_PATH = `${DOCS}/ongoing/manual.json`;
export const MAIN_PATH = `${DOCS}/ongoing/main.json`;
/** What a slot says about itself; the page of the PO has a text for each. */
export const INFOS = ['', 'waiting', 'memory', 'limit', 'login', 'relaunched', 'mainRed'];
/** What the machine asks the PO to do by hand. */
export const MANUAL_CODES = ['login', 'loginSoon'];
/** From this many red reviews in a row, no new lot starts: fixes only. */
export const REDS_BEFORE_FREEZE = 2;
export const RESULTS = ['done', 'questions', 'blocked'];
export const STATES = ['idle', 'running'];
export const TEXT_MAX = 300;
/** The agents with `fixesOnly` in the settings take one fix at a time. */
const FIXES_ONLY = AGENTS.filter((name) => settings.agents[name].fixesOnly === true);
export { AGENTS };

const SLOT = /^([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z]+)-([1-9]\d?)$/;
const ORDER_ID = /^\d{4}-\d{2}-\d{2}-\d{1,3}$/;
const LOT_ID = /^[a-z]+-\d{1,4}$/;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v));
const isText = (v) => typeof v === 'string' && v.length <= TEXT_MAX;
const isLots = (v) => Array.isArray(v) && v.length > 0 && v.every((id) => typeof id === 'string' && LOT_ID.test(id));

/** { machine, agent, index } of a slot name, or null. */
export function parseSlot(slot) {
  const m = SLOT.exec(slot ?? '');
  return m && AGENTS.includes(m[2]) ? { machine: m[1], agent: m[2], index: Number(m[3]) } : null;
}

export const isFix = (id) => id.startsWith('fix-');
export const isFrozen = (main) => main?.result === 'red' && main.reds >= REDS_BEFORE_FREEZE;

/** Checks the keys of an object: every key of `shape` present and right, no other key. Returns the messages. */
function shapeErrors(value, shape, where) {
  if (!isObject(value)) return [`${where}: an object is expected`];
  const errors = Object.keys(value).filter((k) => !Object.hasOwn(shape, k)).map((k) => `${where}: unknown key "${k}"`);
  for (const [key, ok] of Object.entries(shape)) if (!ok(value[key])) errors.push(`${where}: "${key}" is missing or wrong`);
  return errors;
}

const ORDER = { id: (v) => typeof v === 'string' && ORDER_ID.test(v), lots: isLots, resume: (v) => typeof v === 'boolean' };
const RUNNING = { order: ORDER.id, lots: isLots, startedAt: isTime };
const HANDLED = { order: ORDER.id, lots: isLots, result: (v) => RESULTS.includes(v), at: isTime, note: isText };

export function orderFileErrors(data, slot) {
  const errors = shapeErrors(data, { orders: Array.isArray }, 'orders');
  const agent = parseSlot(slot)?.agent;
  if (errors.length > 0) return errors;
  for (const [i, order] of data.orders.entries()) {
    const wrong = shapeErrors(order, ORDER, `order ${i + 1}`);
    errors.push(...wrong);
    if (wrong.length === 0 && FIXES_ONLY.includes(agent) && (order.lots.length !== 1 || !isFix(order.lots[0]))) {
      errors.push(`order ${order.id}: ${agent} takes one fix at a time`);
    }
  }
  return errors;
}

export function statusFileErrors(data) {
  const shape = { seenAt: isTime, state: (v) => STATES.includes(v), info: (v) => INFOS.includes(v), detail: isText, manual: (v) => Array.isArray(v) && v.every((c) => MANUAL_CODES.includes(c)), current: (v) => v === null || isObject(v), handled: Array.isArray };
  const errors = shapeErrors(data, shape, 'status');
  if (errors.length > 0) return errors;
  if (data.current) errors.push(...shapeErrors(data.current, RUNNING, 'current'));
  data.handled.forEach((h, i) => errors.push(...shapeErrors(h, HANDLED, `handled ${i + 1}`)));
  return errors;
}

export function manualFileErrors(data) {
  const errors = shapeErrors(data, { tasks: Array.isArray }, 'manual');
  if (errors.length > 0) return errors;
  const task = { machine: (v) => typeof v === 'string', since: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v), text: (v) => isText(v) && v !== '' };
  return data.tasks.flatMap((x, i) => shapeErrors(x, task, `task ${i + 1}`));
}

export function mainFileErrors(data) {
  return shapeErrors(data, {
    sha: (v) => /^[0-9a-f]{7,40}$/.test(v), at: isTime, result: (v) => ['green', 'red'].includes(v),
    reds: (v) => Number.isInteger(v) && v >= 0, failed: (v) => Array.isArray(v) && v.every(isText),
  }, 'main');
}

function readJson(source, path, errorsOf) {
  const text = source.readFile(path) ?? '';
  const slot = basename(path, '.json');
  const file = { path, slot, data: null, errors: findSecrets(text).map((f) => `${f.what}: not allowed here`) };
  try { file.data = JSON.parse(text); } catch (e) { file.errors.push(`not valid JSON: ${e.message}`); return file; }
  const wrong = errorsOf(file.data, slot);
  file.errors.push(...wrong);
  if (wrong.length > 0) file.data = null;
  return file;
}

const readFolder = (source, dir, errorsOf) => source.listFiles(dir).filter((p) => p.endsWith('.json')).map((path) => readJson(source, path, errorsOf));
const readOne = (source, path, errorsOf) => (source.readFile(path) === null ? null : readJson(source, path, errorsOf));

/** { orders, status, manual, main }: files { path, slot, data, errors }; `data` is null when the format is wrong, a missing file is null. */
export function readOngoing(source) {
  return {
    orders: readFolder(source, ORDERS_DIR, orderFileErrors), status: readFolder(source, STATUS_DIR, statusFileErrors),
    manual: readOne(source, MANUAL_PATH, manualFileErrors), main: readOne(source, MAIN_PATH, mainFileErrors),
  };
}

/** The slots allowed by the inventory: `sessions` of <docs>/machines/<machine>.md is the only source. */
export const allowedSlots = (machines) => machines.flatMap(({ data }) => (Array.isArray(data.sessions) ? data.sessions : []).map((s) => `${data.name}-${s}`));

/** Every slot to show: allowed, seen, or with orders; sorted. */
export const slotNames = (ongoing, machines) => [...new Set([...allowedSlots(machines), ...[...ongoing.orders, ...ongoing.status].map((f) => f.slot)])].sort();

/** The orders of a slot that its machine has not finished. */
export function pendingOrders(ongoing, slot) {
  const orders = ongoing.orders.find((f) => f.slot === slot)?.data?.orders ?? [];
  const handled = new Set((ongoing.status.find((f) => f.slot === slot)?.data?.handled ?? []).map((h) => h.order));
  return orders.filter((o) => !handled.has(o.id));
}

/** The rules of the folder: format, known machine, known lots, one place only for an order id and for a lot. */
export function checkOngoing(ongoing, machines, byId, problems) {
  const names = new Set(machines.map((m) => m.data.name));
  const allowed = new Set(allowedSlots(machines));
  const ids = new Map();
  const lots = new Map();
  for (const file of [...ongoing.orders, ...ongoing.status, ongoing.manual, ongoing.main]) for (const e of file?.errors ?? []) problems.error(file.path, 1, e);
  for (const file of [...ongoing.orders, ...ongoing.status]) {
    const slot = parseSlot(file.slot);
    if (!slot) problems.error(file.path, 1, `the file name is <machine>-<agent>-<index>.json (agents: ${AGENTS.join(', ')})`);
    else if (!names.has(slot.machine)) problems.error(file.path, 1, `machine ${slot.machine} is not in ${MACHINES_DIR}/`);
  }
  for (const task of ongoing.manual?.data?.tasks ?? []) if (!names.has(task.machine)) problems.error(MANUAL_PATH, 1, `machine ${task.machine} is not in ${MACHINES_DIR}/`);
  for (const file of ongoing.orders.filter((f) => f.data)) {
    for (const order of file.data.orders) {
      if (ids.has(order.id)) problems.error(file.path, 1, `order id ${order.id} is used twice`);
      ids.set(order.id, file.slot);
      for (const id of order.lots) if (!byId.has(id)) problems.error(file.path, 1, `order ${order.id}: unknown lot or fix ${id}`);
    }
    if (!allowed.has(file.slot) && pendingOrders(ongoing, file.slot).length > 0) problems.error(file.path, 1, `${file.slot} has orders but is not in the sessions of its machine (${MACHINES_DIR}/)`);
    for (const id of pendingOrders(ongoing, file.slot).flatMap((o) => o.lots)) {
      if (lots.has(id)) problems.error(file.path, 1, `${id} is already waiting or running in ${lots.get(id)}`);
      lots.set(id, file.slot);
    }
  }
}
