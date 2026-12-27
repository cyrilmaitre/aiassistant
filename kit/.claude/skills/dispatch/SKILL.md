---
name: dispatch
description: EXPERIMENTAL. Give lots to sessions on one or several machines through <docs>/ongoing/ (tools/dispatch.mjs), see what runs, what is finished, blocked or offline, and put a lot back in the queue after the PO's answers. Load it when the PO asks which lot to start on which machine, or where the machines are. Not to install the agents on a machine (skill machine-agents).
---

# Dispatch (experimental)

One session, the PM session, writes orders in `<docs>/ongoing/orders/`. On each machine a timer looks at `origin/<main>` every 30 minutes, and a script (no AI) starts a new session per order. The session does the lot, reports and stops.

A slot is one place for a session: `<machine>-<agent>-<index>`. The line `sessions` of the machine file is the only source of truth. An agent with `fixesOnly` in the settings takes one fix at a time.

## Give work
From the PM folder: `pm sync`, edit `<docs>/ongoing/orders/<slot>.json`, `pm check`, commit, `pm push`.
```json
{ "orders": [ { "id": "2026-01-27-1", "lots": ["app-31"], "resume": false } ] }
```
- `id`: date and number, unique, never reused. Several lots = one session, one branch, one merge. `resume`: true for work already started.
- The queue is ordered; an order that waits for a dependency is passed over. Two or three per slot are enough.
- Read the lot first: a question that blocks it goes to the PO before. Never two lots at once on the same files: no tool sees it.
- What the session must know is in the lot; it reads nothing else.

## Follow
`pm sync`, then `node tools/dispatch.mjs status`; the PO sees the same on the page. Results: `done`; `questions` (the PO must answer, or a part is left); `blocked` (read the journal and the note). After the answers: write them in the lot, then a new order with `resume: true`. With `merge: "ask"`, a session ends with `questions` and its merge question: the resume session merges after the `go`.

A slot silent for 12 hours is `OFFLINE`: move its waiting orders; ask the PO about an order already running there.

## State of the main branch
After a full check of `<main>` (a CI job, or you): from a clean PM folder, `node tools/dispatch.mjs report green`, or `report red "<what is red>"`. Two red reports in a row and the slots take fixes only, until a green one.

## By hand
What only a person can do on a machine goes in `<docs>/ongoing/manual.json`: `{ "tasks": [{ "machine": "desk", "since": "2026-01-27", "text": "…" }] }`. Remove the line once done.

## Safety
An order holds only lot ids and never a command. But these sessions act **without a screen and without asking**, with the rights of their account: use a separate account or machine, and read the `headless` command of the settings before you install a slot. Whoever can push to `<main>` can start work on the machines.
