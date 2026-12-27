---
name: machine-setup
description: Measure a machine and register it in the inventory <docs>/machines/ (one file per machine, checked by pm check). Load it when a machine is installed or measured again for this project.
---

# Machine inventory

One file `<docs>/machines/<name>.md` per machine, written from a PM folder (skill `lots`). It says what each machine can do and which sessions may take work there.

1. `node tools/pm.mjs machine <name>` prints a draft (nothing is written). Copy it into the file.
2. Complete it: `title`; `roles` (free words: `lot-sessions`, `ui-tests`…); `cannot`; `sessions`, the sessions allowed to take orders, like `[claude-1]` (`[]` = none), which is the PO's decision; the text, with dated measures.
3. `pm sync`, commit, `pm check`, `pm push`.
4. Tell the PO what has to be done by hand (sign-in, administrator rights). Do not do it yourself.

Every key of the draft is required, no other is allowed. `tailscale` is the name of the machine on a private network, or `""`. **Never in the file**: address, account or person name, e-mail, password, token, key. `pm check` refuses the usual forms, not all of them. One file per machine: update it and its date.
