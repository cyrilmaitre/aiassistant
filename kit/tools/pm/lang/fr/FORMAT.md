# Format des lots, des corrections et des idées

Référence des fichiers lus et vérifiés par `tools/pm.mjs`. Un fichier qui ne respecte pas ce format est une erreur de `pm check`, jamais ignorée. `<docs>` est le dossier `docs` de `aiassistant.json`, `<main>` sa `mainBranch`, `<reports>` son `reports`.

## 1. Noms
- Un lot : `<docs>/lots/lot-<type>-<index>-<description>.md`. Une correction : `<docs>/fixes/fix-<index>-<description>.md`.
  - `<type>` : une clé de `types` dans `aiassistant.json`. `<index>` : deux chiffres au moins, donné par `pm new`, jamais réutilisé.
  - `<description>` : minuscules sans accent et tirets, 2 à 4 mots.
- **Nom complet** = nom du fichier sans `.md` = nom de la branche. **Identifiant court** = `<type>-<index>` (`app-19`), dans les dépendances, les commits et les noms de dossiers. Une tâche : `app-19#T2`. Une question : `app-19#Q3`.
- Seuls les fichiers `.md` posés directement dans ces dossiers sont lus. Un sous-dossier contient des annexes, non vérifiées.

## 2. En-tête
Entre deux lignes `---`, une ligne `clé: valeur` à la fois : texte simple, texte entre guillemets `"…"` (obligatoires s'il commence par `[` ou `"`), liste `[a, b]`, ou `""`. Pas de ligne vide, pas de commentaire. Une clé inconnue, en double ou absente est une erreur.

| Clé | Valeur |
|---|---|
| `id`, `name` | identifiant court et nom complet, égaux au nom du fichier |
| `title`, `summary` | le titre, et une phrase pour les listes |
| `type` | un type de la configuration, ou `fix` |
| `status` | `planned`, `ready`, `in_progress`, `done`, `on_hold`, `cancelled` |
| `po_test` | `none`, `todo`, `ok`, `ko` |
| `owner` | un agent de la configuration, ou `po` |
| `branches` | liste des branches du lot |
| `depends_on`, `soft_depends_on` | lots ou tâches : `[app-05, app-05#T3]` ; une dépendance souple ne bloque pas |
| `waits` | texte libre : ce qui est attendu et n'est pas un lot, ou `""` |
| `adr`, `aliases` | listes : décisions d'architecture, anciens noms (facultatifs pour une correction) |
| `sources` | liste : `idée 33`, `PO 2026-01-13`… |
| `created`, `done` | `AAAA-MM-JJ` ; `done` vaut `""` jusqu'à la fin |
| `priority` | entier facultatif, plus petit = plus tôt |
| `project` | facultatif : un projet du suivi, `P3` (section 9) |

`planned` : écrit, pas prêt. `ready` : peut commencer. `in_progress` : une branche travaille. `on_hold` : suspendu par le PO. `done` : toutes les tâches faites, annulées ou déplacées, toutes les branches fusionnées dans `<main>`, aucune question ouverte. Le test du PO est suivi à part (`po_test`).

Une dépendance forte vers un lot est satisfaite quand il est `done` ; vers une tâche, quand elle est `[x]` et dans `<main>`. Pas de cycle. Ordre de la feuille de route : dépendances, `priority`, numéro.

## 3. Corps
D'abord le titre : `# Lot <id> — <titre>` (`# Correction <id> — <titre>` pour une correction). Puis les sections, dans cet ordre :

1. `## Tâches` — obligatoire, toujours la première
2. `## Questions au PO` — obligatoire (« Aucune question ouverte. » s'il n'y en a pas)
3. `## Constat` — obligatoire pour une correction : ce qui ne va pas, comment le reproduire
4. `## But` — obligatoire pour un lot
5. `## Décidé` — décisions du PO seulement, datées « PO AAAA-MM-JJ »
6. `## Tests attendus`
7. `## Ce que le PO doit pouvoir essayer` — obligatoire si `po_test` n'est pas `none`
8. `## Hors de ce lot`
9. `## Existant` — ce qui existe aujourd'hui, daté
10. `## Journal` — une ligne `- AAAA-MM-JJ : …` par événement
11. `## Notes`

Les sections 3 à 11 sont du markdown libre, sans tableau de plus de 10 lignes (le mettre dans une annexe).

### Tâches
```
### [x] T3 — Lecteur des fichiers
Fait : 2026-01-14 · Branche : lot-app-01-first-screen · Commits : a1b2c3d
Description libre, sur autant de lignes que voulu.
```
Identifiants `T1`, `T2`… et `F1`, `F2`… pour les tâches de fin (en dernier) ; jamais réutilisés, même après annulation.

| Marque | État | La ligne d'informations exige |
|---|---|---|
| `[ ]` | prévue | — |
| `[~]` | en cours | — |
| `[x]` | faite | `Fait : AAAA-MM-JJ` |
| `[-]` | annulée | `Annulée : AAAA-MM-JJ, raison` |
| `[!]` | bloquée | `Bloquée : raison` |
| `[>]` | déplacée | `Déplacée : app-06#T4` (une tâche qui existe) |

La ligne d'informations suit le titre : des champs `Clé : valeur` (une espace de chaque côté des deux-points) séparés par ` · `. Autres clés : `Branche`, `Commits`, `Attend` (`app-05#T3`), `Test du PO` (`oui`), `Ancien`.

« Dans `<main>` » est calculé, jamais écrit : `[x]` et au moins un commit de `<main>` avec la ligne `Lot-Task: <id>/<Tn>`.

### Questions
```
### Q2 — Couleur du bouton
Type : question · Tâche : T4
Contexte libre : les faits, pour que le PO choisisse sans chercher.
- **A** : bleu.
- **B** : rouge.
- **C** : la couleur de la page.
Recommandation : A. C'est la couleur des autres boutons.
Réponse (PO 2026-01-14) : oui, bleu.
```
- Ligne d'informations obligatoire : `Type : question` ou `Type : fusion`, et `Tâche : T4` ou `Tâche : lot`. Facultatif : `Branche` (pour une fusion), `Suite de : Q1`, `Ancien`.
- Trois propositions et une recommandation qui en nomme une. Une question `fusion` n'a ni l'une ni l'autre : sa réponse est `go` ou `pas encore`.
- `Réponse (PO AAAA-MM-JJ) : …` vient en dernier, recopiée mot pour mot. Sans elle, la question est ouverte. Une question rouverte devient une nouvelle question, avec `Suite de : Q<n>`.

## 4. Idées
Un seul fichier, `<docs>/IDEAS.md` :
```
### 56 — Historique des exports
Date : 2026-01-13 · Statut : retenue → app-19
Texte de l'idée.
Note : liens, origine…
```
Statuts : `à étudier`, `proposée` (le PO doit trancher : affichée sur l'accueil), `retenue → <lot>`, `écartée` (raison dans `Note`), `réalisée`. Une idée n'est jamais supprimée, son numéro jamais réutilisé (`pm new-idea`).

## 5. Qui écrit
`<docs>/lots/`, `<docs>/fixes/`, `<docs>/<reports>/`, `<docs>/machines/`, `<docs>/ongoing/`, `<docs>/cards/`, `<docs>/LOTS*.md`, `<docs>/IDEAS*.md`, `<docs>/PROJECTS*.md`, `<docs>/ACTIONS*.md`, `<docs>/RISKS*.md` et `<docs>/REQUESTS*.md` ne changent que sur `<main>`, depuis un dossier PM (un dossier git détaché sur `origin/<main>`), avec `pm sync` puis `pm push`. Une branche de travail n'y touche jamais (`pm check --branch`). `<docs>/LOTS.md` est généré par `pm index --write`.

## 6. Commits
Chaque commit de travail se termine par une ligne par tâche : `Lot-Task: app-05/T3`.

## 7. Bloc des réponses
Ce que donne le bouton « Copier » de la page, à coller à un agent, qui le vérifie avec `pm answers check` :
```
=== Réponses du PO — 2026-01-14 08:12 — origin/main c07e5ca ===
>>> question app-05#Q3 [a1b2c3d4]
| OK pour la recommandation.
>>> fusion app-05#Q7 [0f1e2d3c]
| go
>>> test app-05 [9a8b7c6d]
| partiel
| L'écran s'affiche, mais le titre est coupé.
>>> idée 56 [5e4d3c2b]
| retenir
>>> nouvelle-idée
| Un son quand un export est prêt.
>>> remarque app-05
| Plus long que prévu.
=== fin ===
```
Genres : `question`, `fusion`, `test` (`ok`, `ko` ou `partiel`), `idée` (`retenir`, `écarter` ou `plus tard`), `projet`, `action`, `risque` et `demande` (`>>> action A12 [a1b2c3d4]`), `nouvelle-idée`, `nouvelle-action`, `remarque`. Les huit caractères sont une empreinte du texte source : une réponse à une question qui a changé depuis la copie est refusée.

## 8. Comptes rendus de fusion
`<docs>/<reports>/AAAA-MM-JJ-<id>.md` (`-2`, `-3` pour un autre le même jour), 10 lignes au plus :
```
# app-04 — Export dans un fichier
Lots : app-04 · Branche : lot-app-04-file-export · Fusion : 1a2b3c4d
- Ce qui a changé, en quelques lignes.
À essayer : ouvrir la liste et cliquer sur « Exporter ».
```

## 9. Suivi : projets, actions, risques et demandes
Quatre fichiers, `<docs>/PROJECTS.md`, `<docs>/ACTIONS.md`, `<docs>/RISKS.md` et `<docs>/REQUESTS.md` (les questions que des gens posent au PO). Un élément par `###`, sa ligne d'informations, puis du texte libre :
```
### P3 — Portail client
Date : 2026-01-05 · Statut : actif · Santé : orange · Responsable : Alex · Échéance : 2026-03-01
Où il en est, le prochain jalon, les liens vers le code.

### A12 — Envoyer les chiffres de janvier
Date : 2026-01-14 · Statut : à faire · Responsable : Sam · Échéance : 2026-01-20 · Projet : P3
Demandé en réunion le 14 janvier.

### R4 — Le fournisseur risque d'être en retard
Date : 2026-01-14 · Statut : ouvert · Niveau : élevé · Responsable : Alex · Échéance : 2026-02-01 · Projet : P3
Conséquence, et ce qui est fait.

### Q5 — Depuis quand l'export existe-t-il ?
Date : 2026-01-14 · Statut : brouillon prêt · Demandeur : Robin · Échéance : 2026-01-16 · Projet : P3
Message m-1a2b3c4d. La réponse en une phrase, et ses sources.
```
| | Statut | Autres champs (facultatifs entre crochets) |
|---|---|---|
| Projet `P` | `actif`, `suspendu`, `terminé` | `Santé` (`vert`, `orange`, `rouge`), `Responsable`, [`Échéance` : prochain jalon] |
| Action `A` | `proposée`, `à faire`, `en cours`, `en attente`, `faite`, `annulée` | `Responsable`, [`Échéance`], [`Projet`] |
| Risque `R` | `proposé`, `ouvert`, `accepté`, `fermé` | `Niveau` (`élevé`, `moyen`, `faible`), `Responsable`, [`Échéance` : prochaine revue], [`Projet`] |
| Demande `Q` | `à traiter`, `en recherche`, `brouillon prêt`, `répondue`, `annulée` | `Demandeur`, [`Responsable`], [`Échéance`], [`Projet`] |

- `Date` est le jour de la création. Un élément proposé peut ne pas avoir de responsable : il s'affiche sur l'accueil, où le PO le valide ou l'écarte.
- Les numéros viennent de `pm add`, jamais réutilisés. Un élément n'est jamais supprimé, seulement fermé ; les anciens peuvent aller dans une archive (`ACTIONS-2026.md`).
- En retard : `Échéance` est passée et l'élément n'est pas fermé.

## 10. Annuaire : personnes, équipes et applications
Un fichier par fiche, dans `<docs>/cards/people/`, `<docs>/cards/teams/` et `<docs>/cards/apps/` : un en-tête, puis du texte libre.
```
---
name: alex-martin
title: Alex Martin
role: Responsable d'équipe
site: Lyon
aliases: [Alex]
reports_to: sam-durand
teams: [payments]
apps: [invoice-api]
projects: [P3]
checked: 2026-01-14
---
Texte libre.
```
| Fiche | Clés (toutes facultatives sauf `name`, `title`, `checked`) |
|---|---|
| Personne | `role`, `site`, `email`, `aliases`, `reports_to` (une personne), `teams`, `apps` (celles qu'elle connaît), `projects` |
| Équipe | `summary`, `lead` (une personne), `parent` (une équipe), `apps`, `projects` |
| Application | `summary`, `team`, `contacts` (personnes), `depends_on` (applications), `projects`, `repos`, `links`, `access` (ce qu'il faut et comment le demander) |

- `name` est le nom du fichier, en minuscules avec des tirets ; les autres fiches l'utilisent. Un lien vers une fiche ou un projet qui n'existe pas est refusé.
- Un lien s'écrit d'un seul côté : les membres d'une équipe sont les personnes qui la citent.
- Le responsable d'une action est relié à la personne qui a ce titre, ce nom ou cet autre nom.
- Pour une application, le texte a en général ces titres : `## Architecture`, `## Points d'attention`, `## Comment faire`.
- `checked` : le jour où la fiche a été confirmée. Après 180 jours, la page demande de la revoir.
- Ni mot de passe, ni jeton, ni clé. Une fiche peut être supprimée, quand plus rien ne la cite.

## 11. Processus
Une tâche qui revient, dans `<docs>/cards/processes/`. C'est une fiche (section 10), avec les étapes dans son texte.
```
---
name: monthly-access-review
title: Revue mensuelle des accès
mode: guided
every: month
next: 2026-01-31
owner: alex-martin
apps: [invoice-api]
access: [lecture de la liste des utilisateurs]
checked: 2026-01-14
---
Quand et pourquoi, en une phrase.

## Étapes
1. Exporter la liste des utilisateurs. Bon quand le fichier a une ligne par utilisateur.
2. La comparer aux fiches de l'équipe, et lister les écarts.
3. [stop] Envoyer la liste au responsable de l'équipe.

## Passages
- 2026-01-02 — fait — 2 écarts, envoyé
```
- Clés : `mode` (obligatoire : `draft` brouillon, `guided` guidé ou `alone` seul), `every` (`week`, `month`, `quarter` ou `year`), `next` (la prochaine date), `owner` et `contacts` (personnes), `apps`, `projects`, `access`, `links`, `summary`, `approved` (écrit par l'outil). Les valeurs sont les mêmes dans toutes les langues.
- `[stop]` dans une étape : demander au PO à chaque fois, dans tous les modes. `[allowed]` : le PO laisse passer cette étape en mode `alone` ; en mode guidé, elle est demandée comme les autres. Une étape sans marque n'a pas d'effet au-dehors.
- `alone` vaut pour les étapes telles que le PO les a approuvées (`approved` est leur empreinte). Quand elles changent, le processus redevient guidé jusqu'à une nouvelle approbation du PO.
- Un passage : `- <date> — <état> — <note>`, le plus récent d'abord ; les états sont `en cours`, `fait`, `échec`, `annulé`. Un seul peut être en cours. `pm process <name> start`, `note`, `done`, `failed`, `cancelled` l'écrivent ; `done` avance aussi `next` et `checked`.
- `pm process <name>` affiche comment le faire maintenant. L'accueil de la page montre les processus dont la date est venue et les passages en cours.

## 12. Sites et déplacements
Deux autres sortes de fiches (section 10). Un site, dans `<docs>/cards/sites/` :
```
---
name: lyon
title: Lyon
timezone: Europe/Paris
hours: 09:00-18:00
days: [mon, tue, wed, thu, fri]
holidays: [2026-05-01 Fête du Travail, 2026-07-14 Fête nationale]
checked: 2026-01-14
---
Texte libre : comment entrer, où s'installer, qui appeler.
```
- `timezone` est obligatoire. Sans `hours` ou `days` : 09:00-18:00, du lundi au vendredi. `holidays` est une liste de `AAAA-MM-JJ nom` ; `aliases`, les autres noms du site.
- Le `site` d'une personne est relié au site qui a ce titre, ce nom ou cet autre nom.

Un déplacement du PO, dans `<docs>/cards/trips/` :
```
---
name: 2026-03-lyon
title: Lyon en mars
site: lyon
start: 2026-03-02
end: 2026-03-04
status: proposed
people: [alex-martin]
projects: [P3]
---
## Sujets
## Programme
```
- `status` : `proposed` (proposé), `confirmed` (confirmé), `done` (fait) ou `cancelled` (annulé). 31 jours au plus. Un déplacement n'a pas de `checked`.
- `node tools/agenda.mjs trip <nom>` le croise avec les agendas. Ce qu'il affiche sur les autres personnes n'est jamais recopié dans un fichier.
