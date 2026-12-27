# Format of the lots, fixes and ideas

The reference of the files read and checked by `tools/pm.mjs`. A file that breaks this format is an error of `pm check`, never ignored. `<docs>` is the folder `docs` of `aiassistant.json`, `<main>` its `mainBranch`, `<reports>` its `reports`.

## 1. Names
- A lot: `<docs>/lots/lot-<type>-<index>-<description>.md`. A fix: `<docs>/fixes/fix-<index>-<description>.md`.
  - `<type>`: a key of `types` in `aiassistant.json`. `<index>`: two digits at least, given by `pm new`, never reused.
  - `<description>`: lowercase letters and dashes, 2 to 4 words.
- **Full name** = file name without `.md` = name of the branch. **Short id** = `<type>-<index>` (`app-19`), used in dependencies, commits and folder names. A task: `app-19#T2`. A question: `app-19#Q3`.
- Only the `.md` files directly in these folders are read. A sub-folder holds annexes, not checked.

## 2. Header
Between two `---` lines, one `key: value` per line: plain text, text in quotes `"…"` (needed when it starts with `[` or `"`), a list `[a, b]`, or `""`. No blank line, no comment. An unknown, double or missing key is an error.

| Key | Value |
|---|---|
| `id`, `name` | short id and full name, equal to the file name |
| `title`, `summary` | the title, and one sentence for the lists |
| `type` | a type of the settings, or `fix` |
| `status` | `planned`, `ready`, `in_progress`, `done`, `on_hold`, `cancelled` |
| `po_test` | `none`, `todo`, `ok`, `ko` |
| `owner` | an agent of the settings, or `po` |
| `branches` | list of the branches of the lot |
| `depends_on`, `soft_depends_on` | lots or tasks: `[app-05, app-05#T3]`; a soft dependency does not block |
| `waits` | free text: what it waits for that is not a lot, or `""` |
| `adr`, `aliases` | lists: decision records, old names (optional for a fix) |
| `sources` | list: `idea 33`, `PO 2026-01-13`… |
| `created`, `done` | `YYYY-MM-DD`; `done` is `""` until the end |
| `priority` | optional integer, the smaller the sooner |

`planned`: written, not ready. `ready`: can be started. `in_progress`: a branch is at work. `on_hold`: suspended by the PO. `done`: every task done, cancelled or moved, every branch merged into `<main>`, no open question. The PO's test is separate (`po_test`).

A strong dependency on a lot is satisfied when it is `done`; on a task, when it is `[x]` and in `<main>`. No cycle. Order of the roadmap: dependencies, `priority`, number.

## 3. Body
First the title: `# Lot <id> — <title>` (`# Fix <id> — <title>` for a fix). Then the sections, in this order:

1. `## Tasks` — required, always first
2. `## Questions for the PO` — required ("No open question." when there is none)
3. `## Finding` — required for a fix: what is wrong, how to reproduce it
4. `## Goal` — required for a lot
5. `## Decided` — the PO's decisions only, dated "PO YYYY-MM-DD"
6. `## Expected tests`
7. `## What the PO can try` — required unless `po_test` is `none`
8. `## Out of scope`
9. `## Existing` — what exists today, dated
10. `## Journal` — one line `- YYYY-MM-DD: …` per event
11. `## Notes`

Sections 3 to 11 are free markdown, without a table of more than 10 lines (put it in an annex).

### Tasks
```
### [x] T3 — Reader of the files
Done : 2026-01-14 · Branch : lot-app-01-first-screen · Commits : a1b2c3d
Free description, on as many lines as needed.
```
Ids `T1`, `T2`… and `F1`, `F2`… for the end tasks (last); never reused, even after a cancellation.

| Mark | State | The info line needs |
|---|---|---|
| `[ ]` | planned | — |
| `[~]` | in progress | — |
| `[x]` | done | `Done : YYYY-MM-DD` |
| `[-]` | cancelled | `Cancelled : YYYY-MM-DD, reason` |
| `[!]` | blocked | `Blocked : reason` |
| `[>]` | moved | `Moved : app-06#T4` (an existing task) |

The info line follows the title: fields `Key : value` (a space on each side of the colon) separated by ` · `. Other keys: `Branch`, `Commits`, `Waits for` (`app-05#T3`), `PO test` (`yes`), `Former`.

"In `<main>`" is computed, never written: `[x]` and at least one commit of `<main>` with the line `Lot-Task: <id>/<Tn>`.

### Questions
```
### Q2 — Colour of the button
Type : question · Task : T4
Free context: the facts, so that the PO can choose without searching.
- **A** : blue.
- **B** : red.
- **C** : the colour of the page.
Recommendation : A. It is the colour of the other buttons.
Answer (PO 2026-01-14) : yes, blue.
```
- Info line required: `Type : question` or `Type : merge`, and `Task : T4` or `Task : lot`. Optional: `Branch` (for a merge), `Follows : Q1`, `Former`.
- Three options and a recommendation that names one. A question of type `merge` has neither: its answer is `go` or `not yet`.
- `Answer (PO YYYY-MM-DD) : …` comes last, copied word for word. Without it the question is open. A question opened again is a new one, with `Follows : Q<n>`.

## 4. Ideas
One file, `<docs>/IDEAS.md`:
```
### 56 — History of the exports
Date : 2026-01-13 · Status : retained → app-19
Text of the idea.
Note : links, origin…
```
Statuses: `to study`, `proposed` (the PO has to decide: shown on the home page), `retained → <lot>`, `dismissed` (reason in `Note`), `done`. An idea is never deleted, its number never reused (`pm new-idea`).

## 5. Who writes
`<docs>/lots/`, `<docs>/fixes/`, `<docs>/<reports>/`, `<docs>/machines/`, `<docs>/ongoing/`, `<docs>/LOTS*.md` and `<docs>/IDEAS*.md` change on `<main>` only, from a PM folder (a git folder detached on `origin/<main>`), with `pm sync` then `pm push`. A work branch never touches them (`pm check --branch`). `<docs>/LOTS.md` is generated by `pm index --write`.

## 6. Commits
Every work commit ends with one line per task: `Lot-Task: app-05/T3`.

## 7. Block of answers
What the "Copy" button of the page gives, to paste to an agent, who checks it with `pm answers check`:
```
=== Answers of the PO — 2026-01-14 08:12 — origin/main c07e5ca ===
>>> question app-05#Q3 [a1b2c3d4]
| OK for the recommendation.
>>> merge app-05#Q7 [0f1e2d3c]
| go
>>> test app-05 [9a8b7c6d]
| partial
| The screen is there, but the title is cut.
>>> idea 56 [5e4d3c2b]
| keep
>>> new-idea
| A sound when an export is ready.
>>> remark app-05
| Longer than planned.
=== end ===
```
Kinds: `question`, `merge`, `test` (`ok`, `ko` or `partial`), `idea` (`keep`, `dismiss` or `later`), `new-idea`, `remark`. The eight characters are a fingerprint of the source text: an answer to a question that changed since the copy is refused.

## 8. Merge reports
`<docs>/<reports>/YYYY-MM-DD-<id>.md` (`-2`, `-3` for another one the same day), 10 lines at most:
```
# app-04 — Export to a file
Lots : app-04 · Branch : lot-app-04-file-export · Merge : 1a2b3c4d
- What changed, in a few lines.
To try : open the list and click "Export".
```
