// Loads the words of the lot format, of the PO page and of the prompts, in the language of the project (lang/<language>/).
// `{main}`, `{docs}`, `{reports}`, `{quickCheck}` and `{finalCheck}` are replaced by the settings of the project.
import { readFileSync } from 'node:fs';
import { DOCS, MAIN, settings } from './config.mjs';

/** The values every text of lang/ may use. */
export const projectWords = {
  project: settings.project, main: MAIN, docs: DOCS, reports: settings.reports, quickCheck: settings.checks.quick, finalCheck: settings.checks.final,
};

/** Replaces the known `{name}` placeholders; the others are left for the caller. */
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(values, key) ? String(values[key]) : all));

export const LANG_DIR = `tools/pm/lang/${settings.language}`;
export const readLang = (name) => readFileSync(new URL(`./lang/${settings.language}/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const fillAll = (value) => {
  if (typeof value === 'string') return fill(value, projectWords);
  if (Array.isArray(value)) return value.map(fillAll);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillAll(v)]));
  return value;
};

const raw = fillAll(JSON.parse(readLang('vocab.json')));

export const vocab = {
  ...raw,
  answerRegex: new RegExp(raw.answerPattern),
};

/** The end tasks of a type of lot, or of a fix: the ones of the settings, else the default ones of the language. */
export function endTasksOf(type) {
  const own = type === 'fix' ? settings.fixEndTasks : settings.types[type]?.endTasks;
  return (own ?? raw.templates.endTasks[type === 'fix' ? 'fix' : 'lot']).map((text) => fill(text, projectWords));
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(text) {
  if (!ISO_DATE.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

/** The printed label of a canonical info key, for messages. */
export function infoLabel(keyMap, canonical) {
  return Object.keys(keyMap).find((k) => keyMap[k] === canonical) ?? canonical;
}
