# Résultats du banc acoustique

Données **de test**, jamais utilisées pour l'apprentissage ni le réglage. Critères fixés au commit `54f1804`, test lancé ensuite, une seule fois par variante. 549 scènes, 328 minutes de son. Mesuré sur PC, dans Node, **pas sur iPad**.

## Verdict : 11 critères sur 12

| # | Critère | Seuil | V1 | V2 | |
|---|---|---|---|---|---|
| C1 | Voix seule, notes inventées/min | ≤ 3 | 104,8 | **0,6** | tenu |
| C2 | Voix seule, réussites fantômes/min | ≤ 0,1 | 1,67 | **0,00** | tenu |
| C3 | Conversation seule, notes inventées/min | ≤ 2 | 48,6 | **0,9** | tenu |
| C4 | Musique seule, notes inventées/min | ≤ 5 | 33,3 | **7,2** | **manqué** |
| C5 | Exercice, guitare seule, réussite | perte ≤ 3 points | 97,2 % | **97,2 %** | tenu |
| C6 | Notes vives, guitare seule, réussite | perte ≤ 3 points | 95,5 % | **94,8 %** | tenu |
| C7 | Exercice + voix à 10 dB, F1 | ≥ 75 % | 37,9 % | **82,9 %** | tenu |
| C8 | Exercice + voix à 10 dB, reproches injustifiés/note | ≤ 0,12 | 0,40 | **0,06** | tenu |
| C9 | Exercice + conversation à 10 dB, F1 | ≥ 70 % | 56,8 % | **85,7 %** | tenu |
| C10 | Délai, médiane / P95 | ≤ +5 / +25 ms | 119 / 203 ms | **119 / 203 ms** | tenu |
| C11 | Iowa, hors domaine, notes correctes | perte ≤ 5 points | 94,19 % | **90,70 %** | tenu |
| C12 | Calcul par bloc audio | ≤ 1 ms | 0,135 ms | **0,150 ms** | tenu |

**C4, l'échec.** Deux morceaux sur six portent l'essentiel du problème : *Carefree* (24,7 notes/min) et *Just As Soon* (9,3) ; 0 à 4 pour les autres. Hypothèse **non vérifiée** : ils contiennent des cordes pincées ou frappées, que rien ne distingue d'une guitare jouée dans la pièce. La variante B, sans empreinte, fait mieux sur ce point (2,8/min). Aucun réglage n'a été fait après coup. En pratique : couper la musique, ou choisir l'écoute stricte (3,2/min).

## Trois pistes comparées

| Variante | Guitare seule | Notes vives | Voix seule | Conversation seule | Musique seule | F1 voix 10 dB |
|---|---|---|---|---|---|---|
| V1 | 97,2 % | 95,5 % | 104,8/min | 48,6/min | 33,3/min | 37,9 % |
| A, règles | 91,7 % | 88,9 % | 5,3 | 3,2 | 5,1 | 73,2 % |
| B, mesures | 97,2 % | 95,1 % | 0,8 | 0,2 | **2,8** | 79,1 % |
| **C, hybride** (retenue) | 97,2 % | 94,8 % | **0,6** | 0,9 | 7,2 | **82,9 %** |
| C, écoute stricte | 96,5 % | 92,7 % | 0,2 | 0,5 | 3,2 | 85,7 % |

L'avantage de C sur B est **plus petit sur le test que sur le développement**, et s'inverse sur la musique et la conversation seules. C reste retenue pour la situation signalée, la voix proche. B est une alternative sérieuse à réexaminer avec des données d'iPad.

## Selon le niveau du bruit (exercice, écoute équilibrée)

| Parasite | 20 dB | 10 dB | 5 dB | 0 dB |
|---|---|---|---|---|
| Voix, F1 (V1) | 90,0 (43,4) | 82,9 (37,9) | 80,3 (34,2) | 74,6 (30,7) |
| Conversation, F1 (V1) | 93,2 (63,0) | 85,7 (56,8) | 73,1 (45,5) | 50,9 (30,3) |
| Bruit, F1 (V1) | 91,3 (87,7) | 85,5 (83,7) | 80,8 (80,9) | 75,6 (74,2) |
| Musique, F1 (V1) | 87,1 (60,3) | 65,2 (40,3) | 51,7 (29,8) | 34,5 (19,3) |

Guitare seule : F1 92,7 (88,8). Abstention de 0 à 6 % selon les cas : la précision n'est pas obtenue en refusant tout.

**Ce que la validation ne peut pas faire :** rendre audible une note couverte. Le rappel ne dépasse jamais celui de la V1. Quand la voix est aussi forte que la guitare, environ 3 notes sur 10 restent perdues, mais elles ne sont plus remplacées par des erreurs.

## Solos continus, guitare seule (GuitarSet, notes isolées correctes)

| Guitariste | V1 | V2 | Notes ≥ 250 ms, V1 | V2 |
|---|---|---|---|---|
| 03 | 92,47 % | 91,42 % | 98,08 % | 97,55 % |
| 04 | 90,32 % | 89,39 % | 96,03 % | 94,83 % |
| 05 | 96,25 % | 95,29 % | 99,28 % | 98,56 % |

Coût réel : environ **1 point** de notes perdues sur guitare seule, 3,5 points sur la guitare classique d'Iowa.

## Couverture et risque

| Seuil | Vraies notes gardées, guitare seule | Avec bruit | Part de parasites acceptés | Voix seule, notes/min |
|---|---|---|---|---|
| 0,50 | 96,6 % | 97,3 % | 16,5 % | 1,4 |
| **0,60** | 96,4 % | 97,1 % | 16,0 % | 1,1 |
| 0,80 | 93,0 % | 94,8 % | 12,9 % | 0,6 |
| 0,90 | 91,6 % | 92,9 % | 11,0 % | 0,2 |
| 0,95 | 89,8 % | 90,8 % | 9,1 % | 0,1 |

Tableau à seuil unique ; l'application passe de 0,60 à 0,90 quand un son étranger domine. La « part de parasites » comprend des ornements réels du guitariste, absents des annotations.

**Les confiances ne sont pas des probabilités.** Notes cotées 0,02 : 10 % viennent bien d'une guitare. Cotées 0,29 : 52 %. Cotées 0,89 : 75 %. Cotées 1,00 : 96 %.

## Calcul et mémoire

Bloc de 10,7 ms, 48 kHz, parole continue : 135 → 150 µs en moyenne, P95 162 → 269 µs. Mémoire supplémentaire : environ 0,5 Mo. Modèle : 54 Ko.

## Chant

Le test contient un seul enregistrement de chant réel, un chœur a cappella : 6,0 notes inventées par minute en V1, **0,0** en V2. C'est encourageant, pas une preuve : un chœur n'est pas une personne qui chante près du micro.

## Non mesuré

iPad physique ; voix soliste chantée ; guitare électrique ; traitements audio de Safari ; plusieurs guitares ensemble ; voix d'enfant.

## Reproduire

```
python -I scripts/fetch_sounds.py
node scripts/noise/prepare.ts
node scripts/noise/dataset.ts
node scripts/noise/train.ts export
node scripts/noise/bench.ts test
node scripts/noise/curve.ts test C-hybride
node --expose-gc scripts/noise/cpu.ts
```
