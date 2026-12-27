// Rules on ideas: unique numbers across files, retained ideas point to an existing lot.

/** Rules on all idea files. */
export function checkIdeas(ideaFiles, byId, lots, problems) {
  const names = new Set(lots.map((l) => l.header.name));
  const seen = new Map();
  for (const file of ideaFiles) {
    for (const idea of file.ideas) {
      if (seen.has(idea.number) && seen.get(idea.number) !== file.path) {
        problems.error(file.path, idea.line, `idea number ${idea.number} is also used in ${seen.get(idea.number)}`);
      }
      seen.set(idea.number, file.path);
      if (idea.status?.kind === 'retained' && !byId.has(idea.status.target) && !names.has(idea.status.target)) {
        problems.error(file.path, idea.line, `idea ${idea.number} is retained by an unknown lot: ${idea.status.target}`);
      }
    }
  }
}
