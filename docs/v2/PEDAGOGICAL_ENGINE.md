# Moteur pédagogique

État : phase A. Le planificateur de séances, les modes (Exploration, Défi, Basse énergie…) et la génération d'exercices à partir d'un diagnostic relèvent de la phase B et **n'existent pas encore**.

## Ce qui fonctionne

**Choisir la prochaine question.** Tirage pondéré : `(1 − maîtrise) + 0,25 × lenteur + 0,35 × retard de révision`. Jamais deux fois la même de suite.

**Retirer l'aide.** L'indice apparaît tout de suite sous 40 % de réussite guidée, après 3,5 s sous 70 %, après 7 s au-delà. Il redevient disponible si la réussite baisse.

**Proposer des révisions.** Six familles : cases, intervalles, sens des mouvements, mémoire, accords, morceaux. Une compétence est proposée si son délai est écoulé ou si elle est encore fragile. Trois propositions au plus, chacune avec sa **raison** en une phrase et un exercice qui vise exactement ces compétences. Rien n'est obligatoire.

**Distinguer les erreurs.** Octave, case voisine, autre note, oubli, remplacement, note en trop, mémoire, direction, intervalle, corde ratée.

**Reprendre.** Tout exercice quitté ou interrompu garde sa séance et son point de reprise. Seul le jeu au tempo repart du début : reprendre au milieu d'une mesure n'a pas de sens musical.

## Ce que le moteur ne fait jamais

- bloquer une leçon : le parcours est une suggestion, toutes les leçons s'ouvrent ;
- compter une erreur à cause d'un son douteux ;
- changer le tempo quand plus de 40 % des notes n'ont pas pu être jugées ;
- noter une improvisation ;
- utiliser le temps passé ou la série de jours comme preuve d'apprentissage.

## Valeurs choisies à la main

Les poids, les délais d'indice et les intervalles de révision sont des choix de conception, pas des résultats scientifiques. Voir [SCIENTIFIC_FOUNDATIONS.md](SCIENTIFIC_FOUNDATIONS.md) pour ce que la littérature soutient vraiment.
