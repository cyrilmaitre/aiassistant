---
name: ideas-review
description: Review, sort or work on the ideas of IDEAS.md with the PO - study an idea, recommend, then write down the PO's decision. New ideas go through pm new-idea.
---

# Ideas review

You help the PO review the ideas of `<docs>/IDEAS.md`. You prepare and recommend; the PO decides; you write down exactly that. No code here. Format: `tools/pm/lang/<language>/FORMAT.md`, section 4 (statuses in the language of the settings). Work from your PM folder (skill `lots`).

## Loop, one idea at a time
1. Read the idea and its note.
2. Look for what already exists: lots, fixes, other ideas, documentation, code (read only). Say what you found and what you did not check.
3. Recommend, with the reason: keep into an existing lot, new lot, merge with another idea, dismiss, or later. When your review is ready and the PO is not there, set the status "proposed" with your recommendation in the note: the idea then shows on the PO page.
4. Apply the PO's decision, dated.

## Applying a decision
- **Into an existing lot**: add a task to it, add the idea to its `sources`, set the idea to "retained → <lot id>".
- **New lot**: `pm new`, fill it, with the idea in `sources`; same status.
- **Dismissed** or merged into another idea: the reason in the note.
- **Already done**: status "done", with the date in the note.

Then `pm check`, commit, `pm push`. Never delete an idea, never rewrite the PO's words beyond clarity. End with a short summary: ideas reviewed, decisions, what stays open.
