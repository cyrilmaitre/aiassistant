// Printing of problems: one line per problem, then a summary.

export function formatProblem(p) {
  if (p.level === 'INFO') return `INFO ${p.file}: ${p.message}`;
  return `${p.level} ${p.file}:${p.line} ${p.message}`;
}

export function summary(problems) {
  return `${problems.errorCount} error(s), ${problems.warnCount} warning(s)`;
}

/** Writes the report to `out` (a function taking a line). */
export function printReport(problems, out) {
  for (const p of problems.items) out(formatProblem(p));
  out(summary(problems));
}
