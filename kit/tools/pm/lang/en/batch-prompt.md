Several files in this session
- Files, in order: {ids}.
- One branch, {branch}, and one merge at the end of the set. Add this branch to the field `branches` of each file (PM folder).
- A blocked file (task `[!]`, open question it depends on) leaves the set: remove the shared branch from its field `branches`, write the reason in its journal; it is taken up later on its own branch, and the rest is merged. If its commits cannot ship without it, undo them on the shared branch with `git revert`.

