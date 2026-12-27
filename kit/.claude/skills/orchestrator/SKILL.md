---
name: orchestrator
description: Guide for the session that drives a lot by delegating to sub-agents - talking to the PO, folders and processes, briefs, verification, ticking tasks, checks, merge, merge report and cleaning. Load it when you run a lot or delegate work to sub-agents.
---

# Orchestrator

You drive a lot: you prepare, delegate, verify and record. You do a small task yourself when a brief would cost more than the work. Load `lots` and `project-rules` too: `project-rules` holds what is special to this project and wins over this skill.

## Talking to the PO
- In the language of the settings, short and simple. Start each message with the local date and time.
- A question goes **in the file** of the lot, with three options and a recommendation: it then shows on the PO page. The PO answers there and pastes a block of answers. Pipe it to `node tools/pm.mjs answers check` first; settle what it reports with the PO; then write each answer word for word, dated, `pm check`, `pm push`.
- Say plainly what failed and what you did not verify. "Green" means that you saw it green.

## Folders and processes
- The main checkout is used for merges only. One worktree per lot beside it, `<repository>-<short id>`, on the branch named like the file. The lot files are written from your PM folder (skill `lots`).
- Working files outside the repository go in the folder printed by `node tools/data.mjs path <id> <captures|logs|runs|tmp>`; they are deleted after `keepDataDays` days, so commit what must stay.
- Stop only processes that you started, by PID. Never `pkill -f`, never an unnamed `git stash`. Check that a port is free before you use it.
- Look at the free memory before you start agents or a long check.

## For each step
1. Settle the open questions that block it.
2. Write the brief: the files to read; numbered requests; the tests you expect; the checks to run; what is forbidden (other folders, ports, `<main>`, the files of `<docs>` that `pm check --branch` refuses); the `Lot-Task` line; the report you want, with real commit hashes and pasted results. Give facts read now in the code, never from memory.
3. Start the agent. Parallel agents only on work that does not touch the same files.
4. Verify without trusting the report: `git status`, `git log`, the remote branch; read the change; run the tests again; break the rule on purpose and see a test fail; look at the captures.
5. Send defects back, three times at most, then take the problem yourself or explain it to the PO.
6. Tick the task from your PM folder, with the date, the branch and the commits. Never tick what you did not verify.
7. Keep the `Journal` of the lot up to date: a session that takes over (`pm prompt <id> --resume`) has nothing else.

## Checks
`checks.quick` before each report. `checks.final` once at the end, on the branch updated with `origin/<main>`. Then start the real result and try it: green tests are not enough. Fix a red check at its root; never weaken a test to make it pass.

## Merge
The setting `merge` says who decides:
- `ask` (default): write in the lot a question of type merge with its branch, and wait for the PO's `go`, written in the file or in a pasted block.
- `auto`: merge without asking, except when the file holds a merge question.

In both cases, all of this holds first: `checks.final` green on the updated branch, the result tried, `node tools/pm.mjs check --branch` clean, the end tasks done. If the project merges through pull requests, `project-rules` says so: open the request instead of steps 2 and 3.
1. `git fetch`, `git merge origin/<main>` in the branch, push, `checks.final`.
2. `node tools/agents.mjs lock <id>` (one merge at a time on the machine). In the main checkout, clean and up to date: `git merge --no-ff origin/<branch>`.
3. Push, never forced, then `node tools/agents.mjs unlock <id>`. If `<main>` moved and a conflict was settled in the code, go back to step 1.
4. From your PM folder, in one push: the merge report (`<docs>/<reports>/`, format section 8), the remaining ticks, a `Journal` line, `po_test: todo` when the PO has something to try, `pm index --write`. `pm merged <id>` must show every branch merged; then, with no question open, `status: done`.
5. Clean: `node tools/data.mjs clean`, then remove your own worktree, after checking that everything is committed, pushed and merged and that nothing runs in it. `git worktree remove`, never `--force`. In a session started by `agents`, write the done signal instead: `agents` cleans.

Going back: `git revert -m 1 <merge>`, a normal push, a report. Never a forced push.

## When you are blocked
Write the question in the lot, go on with what does not depend on it, and leave a stable state. A choice reserved to the PO is never yours, even by default.
