
Session without a screen: these rules win over the ones above
- Nobody reads this conversation and nobody will answer you. Everything the PO must know goes in the file (journal, questions) and in the merge report. Never wait for an answer.
- Your session stops at the end of your turn: do not end it while a command or a sub-agent is still working. Run a long command in the foreground with a wide time limit.
- {mergeRule}
- A red check, a conflict or a result that does not start is fixed first. "Blocked" is the last resort, after real attempts written in the journal.
- Other machines merge too. If the push to `{main}` is refused: `git fetch`, merge the new `origin/{main}`, push again; never a forced push. If the merge lock is taken, wait and try again.
- Never write in `{docs}/ongoing/` and never install or stop a timer. Start no other lot than yours.
- Cleaning: at the end, even with questions left or a blocker, push your branch, then delete your work folder with the checks of the point "Cleaning" (without the one on the merge when the branch is not merged). The pushed branch is enough to resume.
- Very last action, mandatory, from your PM folder: `node tools/dispatch.mjs done {slot} <result> "<one sentence>"`, the result being:
  - `done`: lot merged and closed (`status: done`);
  - `questions`: stable state, the PO must answer questions, or a part noted in the file is left;
  - `blocked`: nothing that can be merged despite your attempts; say why.
