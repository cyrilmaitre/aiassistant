// Merge reports: one short file per merge in <docs>/<reports>/,
// named AAAA-MM-JJ-<id>[-N].md, read by `pm check` and shown on the home of the PO page.
import { basename } from 'node:path';
import { DOCS, settings } from './config.mjs';
import { vocab } from './vocab.mjs';

export const REPORTS_DIR = `${DOCS}/${settings.reports}`;
export const MAX_REPORT_LINES = 10;
export const LATEST_REPORTS = 10;
const NAME = /^(\d{4}-\d{2}-\d{2})-([a-z]+-\d+)(?:-(\d+))?\.md$/;
const TITLE = /^# (\S+) — \S/;
const W = vocab.mergeReport;
const INFO = new RegExp(`^${W.lots} : (.+?) · ${W.branch} : (\\S+) · ${W.merge} : ([0-9a-f]{7,40})$`);
const TRY_PREFIX = `${W.toTry} : `;
const TRY = new RegExp(`^${TRY_PREFIX}\\S`);

/** The information line and the line of what to try: shown apart on the page, not in the text. */
export function isFrameLine(line) {
  return INFO.test(line) || TRY.test(line);
}

function lineOf(lines, re) {
  const i = lines.findIndex((l) => re.test(l));
  return i < 0 ? null : { index: i, match: lines[i].match(re) };
}

/** Parses one report; `problems` collects what breaks the format. Returns null for a file that is not a report. */
export function readReport(path, text) {
  const name = basename(path).match(NAME);
  const lines = text.replace(/\n$/, '').split('\n');
  const info = lineOf(lines, INFO);
  const tryLine = lineOf(lines, TRY);
  return {
    path,
    fileName: basename(path),
    date: name?.[1] ?? null,
    id: name?.[2] ?? null,
    sequence: name?.[3] ? Number(name[3]) : 1,
    lineCount: lines.length,
    title: (lines[0] ?? '').replace(/^# /, ''),
    titleOk: TITLE.test(lines[0] ?? ''),
    titleId: lines[0]?.match(TITLE)?.[1] ?? null,
    ids: info ? info.match[1].split(',').map((s) => s.trim()).filter(Boolean) : [],
    branch: info?.match[2] ?? null,
    merge: info?.match[3] ?? null,
    toTry: tryLine ? lines[tryLine.index].slice(TRY_PREFIX.length) : null,
    lines,
  };
}

/** Every file of <docs>/<reports>/ (a README.md there is skipped), newest first: by date, then by sequence. */
export function readReports(source) {
  return source.listFiles(REPORTS_DIR)
    .filter((path) => basename(path) !== 'README.md')
    .map((path) => readReport(path, source.readFile(path) ?? ''))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.sequence - a.sequence || b.fileName.localeCompare(a.fileName));
}

/** The rules of a report: name, length, title, information line, the line of what to try. */
export function checkReports(reports, byId, problems) {
  for (const r of reports) {
    if (r.date === null) {
      problems.error(r.path, 1, 'a merge report is named AAAA-MM-JJ-<id>.md (or -2, -3… for another one the same day)');
      continue;
    }
    if (r.lineCount > MAX_REPORT_LINES) problems.error(r.path, MAX_REPORT_LINES + 1, `a merge report has ${MAX_REPORT_LINES} lines at most (${r.lineCount})`);
    if (!r.titleOk) problems.error(r.path, 1, 'the first line is the title: `# <id> — <title>`');
    else if (r.titleId !== r.id) problems.error(r.path, 1, `the title names ${r.titleId}, the file name ${r.id}`);
    if (r.merge === null) problems.error(r.path, 2, `missing the line \`${W.lots} : <ids> · ${W.branch} : <branch> · ${W.merge} : <hash>\``);
    else if (r.ids[0] !== r.id) problems.error(r.path, 2, `the first lot of « ${W.lots} » must be the one of the file name (${r.id})`);
    for (const id of r.ids) if (!byId.has(id)) problems.warn(r.path, 2, `unknown lot or fix: ${id}`);
    if (r.toTry === null) problems.error(r.path, 1, `missing the line \`${TRY_PREFIX}…\` (what the PO tries)`);
  }
}
