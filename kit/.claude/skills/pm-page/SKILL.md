---
name: pm-page
description: Start, restart or publish on a phone the PO page of the lots (tools/pm.mjs serve) - when the PO asks for the page, does not see a change of its code, or reads "forbidden host".
---

# The PO page

`node tools/pm.mjs serve` shows what waits for the PO, the lots, the ideas and the graph, read from `origin/<main>` at each request. It is read-only and listens on 127.0.0.1 only, on the port of `aiassistant.json`. The PO writes answers in it, copies the block and pastes it to an agent.

- **Start**: `node tools/pm.mjs serve` on any system. On Linux, `tools/pm-page.sh [<ref>]` also opens the browser.
- **Restart** (Linux): `tools/pm-page-restart.sh`, from the main checkout. Its content follows `origin/<main>` by itself; only a change of its code or settings needs a restart. The script stops only this page, by its PID, and refuses anything else on the port.
- The page belongs to the PO: restart it only when the PO asks.

## From a phone
Publish it with a private tunnel to 127.0.0.1, never by opening the port on the network: the page has no password. The tunnel's host name must be allowed: `pm serve --allow-host <name>`, or for the scripts the line `PM_ALLOW_HOST=<name>` in `~/.config/aiassistant/<project folder>.env`. Never a wildcard, never this name in the repository.
