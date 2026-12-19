# Décisions

| # | Décision | Raison | Alternative écartée |
|---|---|---|---|
| D1 | Valider l'**origine** du son dans une couche séparée, sans toucher au détecteur de hauteur | la V1 est juste sur guitare seule ; le défaut est ailleurs | remplacer le détecteur : risque de régression sans bénéfice |
| D2 | Hybride : mesures physiques + petite empreinte spectrale | la meilleure sur la voix proche, la gêne signalée. Sur le test, l'écart avec les mesures seules est faible et s'inverse sur la musique : choix à revoir avec des données d'iPad | règles seules : 5,5 points de guitare perdus sur le test |
| D3 | Pas de réseau profond ni de modèle de parole | 53 Ko suffisent, aucune bibliothèque, calcul en moins d'une milliseconde | modèle préentraîné de plusieurs Mo : aucun gain démontré |
| D4 | Trois issues : accepter, douter, écarter | un doute n'est pas une erreur | décision binaire |
| D5 | Un doute sur la bonne note fait avancer, sans créditer | ne jamais bloquer quelqu'un qui joue juste | demander de rejouer à chaque fois |
| D6 | Dans le calme, on ne rejette jamais | un faux rejet bloque l'exercice (expérience A13) | seuil de rejet unique |
| D7 | Ne pas attendre plus longtemps avant de décider, sauf doute | délai inchangé pour les notes nettes | +70 ms pour tous |
| D8 | Garder la suppression d'écho, de bruit et le gain automatique **désactivés** | ils sont conçus pour garder la voix et effacer le reste ; la guitare est « le reste » | les activer : non mesuré sur iPad, à vérifier avec le test 2 |
| D9 | Séparer aide et autonomie | une réussite montrée ne prouve rien | pénaliser l'usage de l'indice |
| D10 | Journaliser chaque tentative, calculer l'état à partir d'elles | tout recalcul futur reste possible | garder des agrégats |
| D11 | Conserver la maîtrise V1 comme point de départ « à confirmer » | respecter le travail fait sans valider des chiffres gonflés | repartir de zéro |
| D12 | Pas de vérification du doigté | le son ne dit pas de façon fiable sur quelle corde une hauteur est jouée | classifieur de corde, exclu par la spécification |
| D13 | Aucune note pour l'improvisation | jouer hors de la gamme est un choix musical | pourcentage « dans la gamme » |
| D14 | Branche `v2` locale, rien de publié | un envoi sur `main` met l'application en ligne automatiquement | |
| D15 | Enregistrements des corpus hors du dépôt public | licences différentes, 480 Mo | |
