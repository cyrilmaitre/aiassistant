Reprise : ce travail a déjà commencé dans une autre session. Son contexte est perdu ; c'est le journal de la fiche qui porte l'état du travail.
- Depuis ton dossier PM {pmFolder}, lance `node tools/pm.mjs sync`, puis relis le journal et les réponses du PO (lignes `Réponse (PO …)` des questions) de : {lotFiles}.
- Regarde l'état de la branche {branch} : `git fetch`, puis le dossier {worktree} s'il existe ; sinon recrée-le depuis la branche poussée (`git worktree add {worktree} {branch}`), pas depuis origin/{main}.
- Écris dans le journal que la session reprend, avec la date, puis continue là où le journal s'arrête, avec les règles ci-dessous.
