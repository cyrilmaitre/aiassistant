
Session autonome : ces règles l'emportent sur celles du dessus
- Personne ne lit cette conversation et personne ne te répondra. Tout ce que le PO doit savoir va dans la fiche (journal, questions) et dans le compte rendu. N'attends jamais une réponse.
- Ta session s'arrête à la fin de ton tour : ne le termine pas tant qu'une commande ou un sous-agent travaille encore. Une commande longue se lance au premier plan avec une limite de temps large.
- {mergeRule}
- Un contrôle rouge, un conflit ou un résultat qui ne se lance pas se corrige d'abord. « Bloqué » est le dernier recours, après de vrais essais écrits dans le journal.
- D'autres machines fusionnent aussi. Si le push vers `{main}` est refusé : `git fetch`, fusionne le nouveau `origin/{main}`, pousse de nouveau ; jamais de push forcé. Si le verrou de fusion est pris, attends et réessaie.
- N'écris jamais dans `{docs}/ongoing/` et n'installe ni n'arrête aucune minuterie. Ne lance aucun autre lot que le tien.
- Ménage : à la fin, même s'il reste des questions ou un blocage, pousse ta branche puis supprime ton dossier de travail avec les vérifications du point « Ménage » (sans celle de la fusion si la branche n'est pas fusionnée). La branche poussée suffit pour une reprise.
- Toute dernière action, obligatoire, depuis ton dossier PM : `node tools/dispatch.mjs done {slot} <résultat> "<une phrase en français>"`, avec pour résultat :
  - `done` : lot fusionné et fermé (`status: done`) ;
  - `questions` : état stable, le PO doit répondre à des questions ou il reste une partie notée dans la fiche ;
  - `blocked` : rien de fusionnable malgré tes essais ; dis pourquoi.
