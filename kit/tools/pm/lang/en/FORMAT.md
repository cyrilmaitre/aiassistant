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
| `project` | optional: a project of the follow-up, `P3` (section 9) |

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
`<docs>/lots/`, `<docs>/fixes/`, `<docs>/<reports>/`, `<docs>/machines/`, `<docs>/ongoing/`, `<docs>/cards/`, `<docs>/LOTS*.md`, `<docs>/IDEAS*.md`, `<docs>/PROJECTS*.md`, `<docs>/ACTIONS*.md`, `<docs>/RISKS*.md` and `<docs>/REQUESTS*.md` change on `<main>` only, from a PM folder (a git folder detached on `origin/<main>`), with `pm sync` then `pm push`. A work branch never touches them (`pm check --branch`). `<docs>/LOTS.md` is generated by `pm index --write`.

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
Kinds: `question`, `merge`, `test` (`ok`, `ko` or `partial`), `idea` (`keep`, `dismiss` or `later`), `project`, `action`, `risk` and `request` (`>>> action A12 [a1b2c3d4]`), `new-idea`, `new-action`, `remark`. The eight characters are a fingerprint of the source text: an answer to a question that changed since the copy is refused.

## 8. Merge reports
`<docs>/<reports>/YYYY-MM-DD-<id>.md` (`-2`, `-3` for another one the same day), 10 lines at most:
```
# app-04 — Export to a file
Lots : app-04 · Branch : lot-app-04-file-export · Merge : 1a2b3c4d
- What changed, in a few lines.
To try : open the list and click "Export".
```

## 9. Follow-up: projects, actions, risks and requests
Four files, `<docs>/PROJECTS.md`, `<docs>/ACTIONS.md`, `<docs>/RISKS.md` and `<docs>/REQUESTS.md` (questions people ask the PO). One entry per `###`, its info line, then free text:
```
### P3 — Customer portal
Date : 2026-01-05 · Status : active · Health : amber · Owner : Alex · Due : 2026-03-01
Where it stands, the next milestone, links to the code.

### A12 — Send the figures of January
Date : 2026-01-14 · Status : to do · Owner : Sam · Due : 2026-01-20 · Project : P3
Asked in the meeting of 14 January.

### R4 — The supplier may be late
Date : 2026-01-14 · Status : open · Level : high · Owner : Alex · Due : 2026-02-01 · Project : P3
Effect, and what is done about it.

### Q5 — Since when does the export exist?
Date : 2026-01-14 · Status : draft ready · Requester : Robin · Due : 2026-01-16 · Project : P3
Message m-1a2b3c4d. The answer in a sentence, and its sources.
```
| | Status | Other fields (optional in brackets) |
|---|---|---|
| Project `P` | `active`, `on hold`, `finished` | `Health` (`green`, `amber`, `red`), `Owner`, [`Due`: next milestone] |
| Action `A` | `proposed`, `to do`, `in progress`, `waiting`, `done`, `cancelled` | `Owner`, [`Due`], [`Project`] |
| Risk `R` | `proposed`, `open`, `accepted`, `closed` | `Level` (`high`, `medium`, `low`), `Owner`, [`Due`: next review], [`Project`] |
| Request `Q` | `to do`, `in research`, `draft ready`, `answered`, `cancelled` | `Requester`, [`Owner`], [`Due`], [`Project`] |

- `Date` is the day it was created. An entry `proposed` may lack its owner: it shows on the home page, where the PO accepts or dismisses it.
- Numbers come from `pm add`, never reused. An entry is never deleted, only closed; old ones may move to an archive (`ACTIONS-2026.md`).
- Late: `Due` is past and the entry is not closed.

## 10. Directory: people, teams and applications
One file per card, in `<docs>/cards/people/`, `<docs>/cards/teams/` and `<docs>/cards/apps/`: a header, then free text.
```
---
name: alex-martin
title: Alex Martin
role: Team lead
site: Lyon
aliases: [Alex]
reports_to: sam-durand
teams: [payments]
apps: [invoice-api]
projects: [P3]
checked: 2026-01-14
---
Free text.
```
| Card | Keys (all optional but `name`, `title`, `checked`) |
|---|---|
| Person | `role`, `site`, `email`, `aliases`, `reports_to` (a person), `teams`, `apps` (the ones they know), `projects` |
| Team | `summary`, `lead` (a person), `parent` (a team), `apps`, `projects` |
| Application | `summary`, `team`, `contacts` (people), `depends_on` (applications), `projects`, `repos`, `links`, `access` (what is needed and how to ask) |

- `name` is the file name, lowercase with dashes; the other cards use it. A link to a card or a project that does not exist is refused.
- A link is written on one side only: the members of a team are the people who name it.
- The owner of an action is linked to the person with this title, name or alias.
- For an application, the text usually has these headings: `## Architecture`, `## Points of attention`, `## How to`.
- `checked`: the day the card was confirmed. After 180 days the page asks to check it again.
- No password, token or key. A card may be deleted, once nothing names it.

## 11. Processes
A task that comes back, in `<docs>/cards/processes/`. It is a card (section 10), with the steps in its text.
```
---
name: monthly-access-review
title: Monthly access review
mode: guided
every: month
next: 2026-01-31
owner: alex-martin
apps: [invoice-api]
access: [read access to the user list]
checked: 2026-01-14
---
When and why, in a sentence.

## Steps
1. Export the list of the users. Right when the file has one line per user.
2. Compare it with the cards of the team, and list the differences.
3. [stop] Send the list to the lead of the team.

## Runs
- 2026-01-02 — done — 2 differences, sent
```
- Keys: `mode` (needed: `draft`, `guided` or `alone`), `every` (`week`, `month`, `quarter` or `year`), `next` (the next date), `owner` and `contacts` (people), `apps`, `projects`, `access`, `links`, `summary`, `approved` (written by the tool). The values are the same in every language.
- `[stop]` in a step: ask the PO every time, in every mode. `[allowed]`: the PO lets this step pass in the mode `alone`; guided, it is asked like the others. A step without a mark has no effect outside.
- `alone` holds for the steps as the PO approved them (`approved` is their fingerprint). When they change, the process is guided until the PO approves it again.
- A run: `- <date> — <state> — <note>`, the latest first; the states are `in progress`, `done`, `failed`, `cancelled`. Only one may be in progress. `pm process <name> start`, `note`, `done`, `failed`, `cancelled` write it; `done` also moves `next` and `checked`.
- `pm process <name>` prints how to do it now. The page shows on its home the processes whose date has come and the runs in progress.

## 12. Sites and trips
Two more kinds of cards (section 10). A site, in `<docs>/cards/sites/`:
```
---
name: lyon
title: Lyon
timezone: Europe/Paris
hours: 09:00-18:00
days: [mon, tue, wed, thu, fri]
holidays: [2026-05-01 Labour Day, 2026-07-14 National Day]
checked: 2026-01-14
---
Free text: how to get in, where to sit, who to call.
```
- `timezone` is needed. Without `hours` or `days`: 09:00-18:00, Monday to Friday. `holidays` is a list of `YYYY-MM-DD name`; `aliases` other names of the site.
- The `site` of a person is linked to the site with this title, name or alias.

A trip of the PO, in `<docs>/cards/trips/`:
```
---
name: 2026-03-lyon
title: Lyon in March
site: lyon
start: 2026-03-02
end: 2026-03-04
status: proposed
people: [alex-martin]
projects: [P3]
---
## Topics
## Schedule
```
- `status`: `proposed`, `confirmed`, `done` or `cancelled`. 31 days at most. A trip has no `checked`.
- `node tools/agenda.mjs trip <name>` crosses it with the calendars. What it prints about other people is never copied into a file.
