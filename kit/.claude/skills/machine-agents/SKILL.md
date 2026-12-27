---
name: machine-agents
description: EXPERIMENTAL. On one machine, install, start, check, add or stop the agents that take their work from git (slots <machine>-<agent>-<index>, tools/dispatch.mjs). Load it when the PO asks to start, add, check or stop the agents of this machine. Not to choose the lots (skill dispatch).
---

# The agents of this machine (experimental)

A slot is a timer that looks at git every 30 minutes and starts a session when there is an order. The sessions allowed here are the line `sessions` of `<docs>/machines/<machine>.md`; adding one is the PO's decision. A machine without a file is registered first (skill `machine-setup`).

## Start
From an up-to-date PM folder of this machine:
1. Read with the PO the `headless` command of the agent in `aiassistant.json`: it decides what a session may do without asking. Test it with a tiny prompt. Signing in is the PO's job; never show or store a token.
2. `git push --dry-run origin HEAD:<main>` works without a question.
3. `node tools/dispatch.mjs install <machine>` (all its sessions) or `install <slot>`. It creates `<repository>-pm-run-<agent>-<n>` (always reset: never work there), `<repository>-pm-lot-<agent>-<n>` (the PM folder of the sessions), and the timer (systemd on Linux, the task scheduler on Windows).
4. `node tools/dispatch.mjs tick <slot>` looks at once.
5. `pm sync`, then `node tools/dispatch.mjs status`: the slot is `idle` or `running`.

## Check
`node tools/dispatch.mjs status`; the timers `aiassistant-<project>-<slot>`; and `~/.local/state/aiassistant/<project>/dispatch/<slot>/` (`state.json`, `session.log`, `prompt.md`). The real progress is in the journal of the lot and on its branch.

## Stop
`node tools/dispatch.mjs remove <slot>` stops the timer; the session in progress goes on. Stopping it too loses what it did not push: ask the PO, then stop only the PID of `state.json`. Say that the slot is stopped, so that its orders are moved.
