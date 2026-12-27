## Project management (aiassistant)
- The work is split into lots and fixes, `.md` files read by `node tools/pm.mjs`. Settings: `aiassistant.json`. Load the skill `lots` before you read or change one, `orchestrator` to run one, and `project-rules` in every session (all in `.claude/skills/`).
- Projects, actions and risks are in three registers beside the lots: skill `follow-up`. People, teams and applications have a card each: skill `directory`. The tasks that come back are processes: skill `process`. The mails of the PO: skill `mail`. Their calendar and trips: skill `agenda`.
- These files change on the main branch only, from a PM folder, with `pm sync` and `pm push`; never on a work branch.
- Questions to the PO are written in the lot, with three options and a recommendation. The PO answers on the page (`node tools/pm.mjs serve`) and pastes a block of answers: check it with `node tools/pm.mjs answers check`, then write the answers word for word.
- The files of `aiassistant.lock.json` belong to the kit: change them in the kit, not here.
