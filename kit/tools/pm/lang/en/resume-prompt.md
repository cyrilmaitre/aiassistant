Resume: this work already started in another session. Its context is lost; the journal of the file carries the state of the work.
- From your PM folder {pmFolder}, run `node tools/pm.mjs sync`, then read again the journal and the PO's answers (lines `Answer (PO …)` of the questions) of: {lotFiles}.
- Look at the state of the branch {branch}: `git fetch`, then the folder {worktree} if it exists; otherwise create it again from the pushed branch (`git worktree add {worktree} {branch}`), not from origin/{main}.
- Write in the journal that the session takes over, dated, then go on where the journal stops, with the rules below.
