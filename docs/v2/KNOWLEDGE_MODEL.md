# Modèle de connaissances

État : le **socle** est en place (phase A). Le graphe avec dépendances souples et le diagnostic des difficultés récurrentes relèvent de la phase B et ne sont pas implémentés.

## Familles de compétences suivies

| Préfixe | Compétence | Évaluée par |
|---|---|---|
| `pos:corde:case` | trouver et jouer une case | chasse aux notes (sans aide), tablature (guidée) |
| `int:n` | nommer un intervalle | oreille |
| `dir:n` | entendre le sens d'un mouvement | oreille |
| `mem:n` | rejouer n notes de mémoire | écho |
| `chord:id` | faire sonner toutes les cordes d'un accord | accords |
| `piece:id:mode` | enchaîner un morceau entier | tablature, tempo |

`int` et `dir` étaient confondues en V1. `mem` et `piece` n'existaient pas.

## Ce que l'on sait d'une compétence

| Dimension | Champ | Ce qui la fait bouger |
|---|---|---|
| Autonomie | `mastery` | réussite ou échec **sans aide** ; échec malgré l'aide, à demi-poids |
| Acquisition | `guided` | toute tentative jugée, aidée ou non ; règle le retrait de l'indice |
| Fluidité | `ms` | temps de réponse des réussites sans aide |
| Rétention | `days`, `retained` | réussite sans aide un autre jour, puis après au moins 18 heures |
| Transfert | `activities` | activités distinctes où elle a été réussie sans aide |
| Quantité de preuves | `attempts`, `correct`, `helped` | comptes bruts |

La **qualité** des preuves est assurée en amont : une tentative `non-evaluable` laisse l'état strictement identique, date comprise.

## Étapes affichées

| Étape | Condition |
|---|---|
| Nouveau | aucune tentative jugée |
| À confirmer | niveau repris de la V1, moins de 3 essais sans aide depuis |
| En découverte | le reste |
| Réussi sans aide | maîtrise ≥ 0,7 et au moins 3 essais sans aide |
| Consolidé | maîtrise ≥ 0,75, 3 jours distincts, 2 réussites après une nuit |

Ces seuils sont **choisis à la main**. Ils respectent deux propriétés testées : cinquante réussites d'affilée ne donnent jamais « Consolidé », et dix réussites aidées ne donnent jamais « Réussi sans aide ».

## Reprise des données de la V1

La V1 mélangeait réussites aidées et autonomes. La maîtrise est donc gardée comme **point de départ**, les compteurs repartent à zéro et les anciennes valeurs restent consultables dans le champ `v1`. Rien n'est effacé.

## Limites connues

- Aucune incertitude chiffrée n'accompagne la maîtrise ; seuls les comptes la suggèrent.
- Une case réussie sur tablature ne dit pas quelle **corde** a été jouée : le son ne permet pas de le savoir de façon fiable, et Cordelia ne prétend pas vérifier le doigté.
- Les moyennes exponentielles oublient le détail ; le journal le conserve et permet de tout recalculer.
