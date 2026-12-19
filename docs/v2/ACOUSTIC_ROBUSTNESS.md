# Robustesse acoustique

## Principe

Le détecteur de la V1 cherche une périodicité. Une voyelle est périodique : la parole déclenche donc des notes, quel que soit son niveau. Plutôt que de remplacer un détecteur juste sur guitare seule, la V2 ajoute une question après lui : **cette note vient-elle d'une corde pincée ?**

Pour chaque note, deux descriptions :

- **24 mesures physiques** : netteté de l'attaque, immobilité de la hauteur, décroissance, régularité des harmoniques, ce qui précédait ;
- une **empreinte** de 20 bandes de fréquence sur 12 instants, de 0,6 s avant à 0,16 s après l'attaque.

Un réseau de 24 neurones donne trois scores : corde, voix, autre. Tout reste sous 5 kHz, car les corpus de parole sont échantillonnés à 16 kHz : sans cette limite, le modèle aurait pu reconnaître la bande passante au lieu du son.

## Accepter, douter, écarter

| Écoute | Accepter | Accepter si un son étranger domine | Écarter si un son étranger domine |
|---|---|---|---|
| Souple | 0,40 | 0,80 | 0,10 |
| Équilibrée (défaut) | 0,60 | 0,90 | 0,20 |
| Stricte | 0,90 | 0,97 | 0,40 |

Dans le calme, rien n'est écarté. En cas de doute, la décision attend au plus 70 ms. Un soupçon de son étranger monte à chaque note étrangère, retombe en quelques secondes, et plus vite si une note de guitare nette est entendue. C'est la seule adaptation automatique : le modèle et les seuils ne changent jamais seuls.

## Données

| Source | Contenu | Licence | Usage |
|---|---|---|---|
| GuitarSet | 6 guitaristes, guitare acoustique | CC BY 4.0 | guitare |
| FLEURS fr_fr | phrases lues en français | CC BY 4.0 | voix proche |
| AMI | réunions, micro lointain | CC BY 4.0 | conversation |
| DEMAND | lieux réels | CC BY 4.0 (Zenodo), CC BY-SA 3.0 (document joint) | bruit |
| Wikimedia Commons | 12 morceaux libres | selon le fichier | musique |
| Iowa MIS | notes isolées de guitare classique | usage libre déclaré | contrôle hors domaine |

Développement et test sont **disjoints** par guitariste (00 à 02, 03 à 05), locuteur, lieu et morceau. Les enregistrements restent hors du dépôt.

Quatre types de scènes : `jeu` (solos), `exercice` (notes isolées), `vif` (notes courtes et détachées), `seul` (parasite sans guitare). Mélanges à 20, 10, 5 et 0 dB. Appariement un à un entre notes jouées et détectées.

## Critères d'acceptation

**Fixés avant toute mesure de la V2 sur les données de test.** Ils portent sur la variante `C-hybride`, écoute équilibrée, moyennée sur les niveaux sauf mention contraire. Les valeurs entre parenthèses viennent du développement : V1 puis V2. Des marges sont prévues, car les chiffres de développement de la V2 sont optimistes : le modèle a appris sur les mêmes personnes.

| # | Critère | Seuil | Développement (V1 → V2) |
|---|---|---|---|
| C1 | Voix seule, notes inventées par minute | ≤ 3 | 108,1 → 0,6 |
| C2 | Voix seule, réussites fantômes par minute | ≤ 0,1 | 2,17 → 0,00 |
| C3 | Conversation seule, notes inventées par minute | ≤ 2 | 45,4 → 0,2 |
| C4 | Musique seule, notes inventées par minute | ≤ 5 | 32,4 → 0,3 |
| C5 | Exercice, guitare seule : perte de réussite par rapport à la V1 | ≤ 3 points | 97,8 → 96,4 % |
| C6 | Notes vives, guitare seule : perte par rapport à la V1 | ≤ 3 points | 97,1 → 96,6 % |
| C7 | Exercice + voix à 10 dB : F1 | ≥ 75 % | 34,4 → 86,0 % |
| C8 | Exercice + voix à 10 dB : reproches injustifiés par note | ≤ 0,12 | 0,44 → 0,05 |
| C9 | Exercice + conversation à 10 dB : F1 | ≥ 70 % | 52,9 → 77,8 % |
| C10 | Délai attaque → décision, médiane et P95 par rapport à la V1 | ≤ +5 ms et ≤ +25 ms | 110/168 → 110/171 ms |
| C11 | Iowa, hors domaine : perte de notes correctes par rapport à la V1 | ≤ 5 points | non mesuré |
| C12 | Calcul par trame de 11,6 ms, sur ce PC | ≤ 1 ms | non mesuré |

Justification : C1 à C4 demandent une gêne au moins dix fois plus faible qu'en V1, soit au plus une fausse note toutes les 12 à 30 secondes. C5, C6 et C11 disent qu'un gain contre le bruit ne vaut rien s'il fait perdre la guitare.

Règle : le test est lancé **une seule fois** pour la variante retenue. Un critère manqué est publié comme tel et n'entraîne aucun réglage sur les données de test.

Résultat : **11 critères tenus sur 12**, la musique d'ambiance (C4) est manquée. Détail dans [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md).

## Validation sur iPad

Aucune mesure n'a été faite sur un iPad physique. Voir [IPAD_VALIDATION.md](IPAD_VALIDATION.md).
