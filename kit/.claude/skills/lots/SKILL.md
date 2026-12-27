---
name: lots
description: How the work is split into lots and fixes - the files and their format, statuses, tasks, questions, dependencies, the pm tool (tools/pm.mjs), the PM folders, the Lot-Task line of the commits and the PO page. Load before creating, reading, updating or closing a lot or a fix.
---

# Lots and fixes

A lot is one unit of work, with its own branch and its own `.md` file. A fix is a small independent correction with the same workflow. The files live in git, are read by `node tools/pm.mjs <command>` (`pm` below) and shown to the PO (the person who decides) on a read-only page. No database.

- **Settings**: `aiassistant.json` at the root. Below, `<docs>`, `<main>`, `<reports>` are its `docs`, `mainBranch` and `reports`; `checks.quick` and `checks.final` its commands (`pm config checks.final` prints one).
- **Format**: `tools/pm/lang/<language>/FORMAT.md`, `<language>` being the one of the settings. Read it before you write a file; it wins over this skill. The words of the files (`Done`, `Answer`…) are the ones of that language. `pm check` validates everything.

## Numbers: only through `pm`
From a PM folder: `pm new <type> <description>` creates a lot or a fix (`fix`) from a template, takes the next free number over every branch, and pushes it at once to reserve it. `pm new-idea "<title>"` does the same for an idea. Then fill the file. Never pick, reuse or copy a number by hand.

## Who writes what
- The files of `<docs>` listed in the format, section 5, change **on `<main>` only**, from a **PM folder**: a folder beside the main checkout, detached on `origin/<main>`, one per agent (`<repository>-<pmFolder>`; `pm setup` creates the missing ones). Never on a work branch.
- **Cycle**: `pm sync` → edit → commit → `pm check` → `pm push`. `pm push` refuses any other file and any error, then pushes to `<main>` and retries when it is refused. It needs no go from the PO; everything else on `<main>` follows the merge rule of the skill `orchestrator`.
- Only the orchestrator ticks `[x]`, sets `done` and writes the merge reports. The agent `projectmanagement` writes the PO's answers word for word and changes tasks on a dated PO decision.
- A lot or a fix found on the way is created by the agent of the session; do not leave it in a conversation.

## Tasks, questions, dependencies
- One task = one step that can be verified. The end tasks (`F1`…) come from the settings and are last.
- Every question has the facts, three options and a recommendation. For a yes/no question, the third is a middle way or "later, in another lot". Settle the questions before the work that depends on them; an open one never holds back the rest.
- Never decide in place of the PO what `project-rules` keeps for the PO.
- Strong dependencies block, soft ones do not. A lot inserted between two others takes the next number and is placed by its dependencies.

## Commits
Every work commit ends with `Lot-Task: <id>/<Tn>`, one line per task. `pm merged` shows the ticked tasks without such a commit in `<main>`.

## Commands
| Command | Use |
|---|---|
| `pm check [--branch]` | validates every file; `--branch`: also refuses the files a work branch must not touch |
| `pm new`, `pm new-idea`, `pm sync`, `pm push` | the PM folder cycle |
| `pm add`, `pm list` | projects, actions, risks and requests (skill `follow-up`) |
| `pm list person`, `team` or `app`, `pm card <name>` | the cards (skill `directory`) |
| `pm list process [--late]`, `pm process <name> …` | the processes and their runs (skill `process`) |
| `pm merged [<id>]` | which branches are merged, which done tasks are in `<main>` |
| `pm answers check` | checks a block of answers read on the standard input |
| `pm index [--write]` | prints or writes `<docs>/LOTS.md` |
| `pm prompt <id> [<id>…] [--agent <name>] [--resume]` | the start prompt of a session; several ids: one session, one branch, one merge |
| `pm serve` | the PO page (skill `pm-page`) |
| `pm setup`, `pm config <key>`, `pm machine <name>` | the PM folders, one setting, the draft of a machine file |

## Closing
A lot or a fix is `done` when every task is finished, every branch merged and no question open. `pm check` warns when one could be closed and is not.
