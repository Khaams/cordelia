# Audit de la version 1

État examiné : branche `main`, commit `a03e82d`. Les constats viennent de la lecture du code et de mesures rejouées sur la branche `v2`.

Conventions de ces documents : **vérifié** = mesuré ou lu dans le code ; **rapporté** = repris d'un document ou d'une publication sans nouvelle mesure ; **hypothèse** = non testé ; **à valider sur iPad** = impossible à établir sur un PC.

## Baseline reproduite (vérifié)

| Mesure | Documentée en V1 | Rejouée |
|---|---|---|
| Vérification des types | sans erreur | sans erreur |
| Tests unitaires | 49 réussis | 49 réussis |
| GuitarSet, guitariste 03 : notes isolées correctes | 92,47 % | 92,47 % |
| GuitarSet 03, notes d'au moins 250 ms | 98,08 % | 98,08 % |
| Délai attaque → confirmation, médiane / P95 | 75 / 134 ms | 75 / 134 ms |
| Calcul par trame de 11,6 ms | 178 µs | 178 µs |

Jamais testé : un iPad réel. C'est vrai pour la V1 comme pour la V2 à ce jour.

## Acoustique : ce que le banc de la V1 ne montrait pas (vérifié)

La V1 n'avait été mesurée que sur de la guitare seule. Avec d'autres sons, sur les scènes de développement :

| Scène | V1 |
|---|---|
| Voix proche, personne ne joue | 108 notes inventées par minute, 2,2 réussites fantômes par minute |
| Conversation lointaine | 45 notes par minute |
| Musique | 32 à 60 notes par minute |
| Ventilation, rue, cuisine | environ 2 notes par minute |
| Exercice avec une voix à 10 dB sous la guitare | F1 de 34 % contre 87 % sans voix, 0,44 reproche injustifié par note |

Cause : la chaîne cherche une **périodicité**. Une voyelle est périodique. Le seuil de bruit est relatif au niveau ambiant, donc baisser le volume de la voix ne change rien : elle déclenche autant de notes à −20 dB. Les bruits non périodiques sont, eux, bien rejetés. Le problème n'est pas le bruit, c'est la parole.

## Pédagogie : mesures fausses ou trompeuses (vérifié dans le code)

| Endroit | Défaut | Effet |
|---|---|---|
| Accords | l'échec était remis à zéro à chaque corde | le résultat ne dépendait que de la dernière corde |
| Chasse aux notes | l'indice s'affichait d'emblée sous 40 % de maîtrise et la réussite comptait entière | maîtrise gonflée par l'aide |
| Écho | une note oubliée d'une phrase était imputée à la case du manche | une erreur de mémoire dégradait la connaissance du manche |
| Oreille | « plus haut ou plus bas » alimentait la même compétence que « quel intervalle » | deux aptitudes mélangées |
| Jeu au tempo | temps de réponse fixe de 1200 ms enregistré pour chaque note | donnée inventée |
| Jeu au tempo | notes en trop comptées mais jamais montrées, pas de distinction entre oubli et remplacement | diagnostic impossible |
| Tablature | réussir en lisant la position valait autant que la retrouver seul | autonomie surestimée |
| Compétences | un seul nombre, sans date de réussite espacée | vingt réussites d'affilée ressemblaient à un acquis durable |
| Révisions | limitées aux cases du manche | intervalles, accords et morceaux jamais revus |
| Séances | quitter un exercice effaçait tout | séances courtes invisibles, pas de reprise |
| Données | aucun historique, seulement un agrégat | impossible de vérifier ou de refaire un calcul |
| Improvisation | pourcentage de notes « dans la gamme » présenté comme une précision | jugement artistique déguisé |

## Ce qui était déjà solide

Détection de hauteur sur guitare seule, correction d'octave sans pénalité, reprise après interruption du micro, hors connexion complet, sauvegarde validée, aucun envoi réseau. Ces points sont conservés et couverts par des tests de non-régression.

## Écarts restants

Rythme (contretemps, subdivisions), validation polyphonique des accords, bibliothèque de partitions, théorie interactive, studio complet, planificateur : phases B à E, voir [ROADMAP.md](ROADMAP.md).
