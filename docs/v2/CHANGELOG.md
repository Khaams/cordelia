# Journal des versions

## 2.0.0-alpha.1, phase A (branche `v2`, non publiée)

### Ajouté
- Reconnaissance de l'origine des sons : guitare, voix ou autre. Une voix seule crée 0,6 fausse note par minute au lieu de 105, et n'a validé aucun exercice sur les données de test.
- Indicateur discret pendant les exercices, conseils seulement si la gêne dure.
- Trois niveaux d'écoute : souple, équilibrée, stricte.
- Réglage facultatif selon la pièce, et test complet avec voix dans l'écran de diagnostic.
- Reprise d'un exercice interrompu ; les séances incomplètes sont conservées.
- Révisions pour toutes les compétences, avec la raison de chaque proposition.
- Journal détaillé des tentatives, export CSV, effacement complet des données.
- Oublis, remplacements et notes en trop distingués au tempo.

### Corrigé
- Résultat d'un accord calculé sur toutes ses cordes, et non la dernière.
- Réussir avec un indice ne compte plus comme savoir faire seul.
- Une erreur de mémoire ne dégrade plus la connaissance du manche.
- « Plus haut ou plus bas » et « quel intervalle » ne partagent plus la même compétence.
- Plus de temps de réponse inventé au tempo.
- Une improvisation n'est plus notée en pourcentage.

### Modifié
- Base de données en version 2, migration automatique avec copie des données d'origine.
- Sauvegardes en version 2 ; les fichiers de la version 1 restent importables. Un fichier de la version 2 ne s'ouvre pas dans la version 1.

### Limites connues
- Musique d'ambiance : 7,2 fausses notes par minute, au-dessus de l'objectif de 5. Voir [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md).
- Guitare seule : environ 1 note sur 100 de plus qu'en version 1 n'est pas reconnue.

### Non testé
- Tout ce qui dépend d'un iPad physique : voir [IPAD_VALIDATION.md](IPAD_VALIDATION.md).
