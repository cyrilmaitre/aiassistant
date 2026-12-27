Plusieurs fiches dans cette session
- Fiches, dans l'ordre : {ids}.
- Une seule branche, {branch}, et une seule fusion à la fin de l'ensemble. Ajoute cette branche au champ `branches` de chaque fiche (dossier PM).
- Une fiche bloquée (tâche `[!]`, question ouverte dont elle dépend) sort de l'ensemble : retire la branche commune de son champ `branches`, écris la raison dans son journal ; elle sera reprise plus tard sur sa propre branche, et le reste est fusionné. Si ses commits ne peuvent pas partir sans elle, annule-les sur la branche commune avec `git revert`.

