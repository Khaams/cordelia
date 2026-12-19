# Expériences

Une ligne par expérience, résultats négatifs compris. « Développement » = données de réglage, donc chiffres optimistes. Les résultats sur données réservées sont dans [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md).

## Phase A

| # | Hypothèse | Expérience | Résultat | Interprétation | Décision | Suite |
|---|---|---|---|---|---|---|
| A1 | La voix perturbe surtout par son niveau | V1 sur voix seule à 0, −10 et −20 dB | environ 108 fausses notes/min quel que soit le niveau | le seuil s'adapte au bruit ; la périodicité suffit à déclencher | baisser la sensibilité ne résout rien | chercher l'origine du son |
| A2 | Des règles physiques suffisent (attaque, stabilité, décroissance) | variante A | voix 108 → 7 à 11/min, mais 9 à 11 points de réussite perdus sur guitare seule | **négatif** : trop de vraies notes refusées | rejetée | classifieur |
| A3 | Un petit modèle sur 24 mesures fait mieux | variante B | voix à 1 à 3/min, guitare −2 à −4 points | compromis correct, modèle très léger | gardée comme repli | ajouter le contexte spectral |
| A4 | Ajouter une empreinte temps-fréquence aide | variante C (264 entrées, 24 neurones) | AUC 0,980 → 0,985, voix sous 1/min | gain réel mais modeste | retenue | vérifier hors domaine |
| A5 | L'empreinte seule suffirait | empreinte sans mesures | AUC 0,95 | **négatif** | rejetée | |
| A6 | Attendre 70 ms de plus améliore nettement la décision | relecture à 0, 35 et 70 ms | AUC +0,001 ; mais +8 points de notes graves gardées | **négatif** en moyenne, utile dans le grave | attente réservée aux cas douteux | |
| A7 | Les étiquettes du jeu d'apprentissage sont fiables | examen des erreurs | des ornements du guitariste étaient comptés comme parasites | **erreur de méthode corrigée**, AUC 0,95 → 0,986 | notes aussi déclenchées par la guitare seule exclues | |
| A8 | Le modèle tient sur des timbres inconnus | égalisation aléatoire guitare et micro | AUC 0,987 → 0,985 | stable | conservée à l'apprentissage | Iowa en test |
| A9 | Entraîné sur de la parole, il rejette aussi le chant | voix de synthèse à hauteur tenue | **négatif** : jusqu'à 38 fausses notes/min | les corpus de parole ont peu de sons tenus | voix tenues synthétiques ajoutées | test avec chant réel |
| A10 | Plus de voix tenues, mieux c'est | un tiers des parasites, attaques de 6 ms | **négatif** : guitare seule 97 → 94 %, cordes de synthèse refusées | certaines « voix » étaient des cordes pincées | attaques ≥ 25 ms, trois fois moins d'exemples | |
| A11 | Quand une voix est déjà présente, il faut exiger plus | seuil 0,6 → 0,9 sous son étranger | voix 1,1 → 0,3/min, une note perdue sur 137 | bon échange | adoptée | |
| A12 | Le modèle juge le timbre, pas le rythme | mêmes cordes, notes espacées de 1,2 s puis 0,45 s | **négatif** : confiance 1,00 → 0,10 ; sur vraies notes détachées 97 → 92 % | des notes courtes et détachées ressemblent à des syllabes | scènes « vif » ajoutées à l'apprentissage et au banc | |
| A13 | Écarter est la bonne réponse à un son improbable | chasse aux notes sur la corde la plus grave | **négatif** : après deux doutes, l'exercice se bloquait | un faux rejet coûte plus cher qu'un doute | dans le calme, on doute, on n'écarte plus | |
| A14 | L'hybride reste le meilleur sur des personnes jamais entendues | test unique, 4 chaînes comparées | voix 104,8 → 0,6/min, guitare inchangée à 97,2 % ; mais musique à 7,2/min contre 2,8 pour les mesures seules | **un critère sur douze manqué** ; l'avantage sur la variante B est plus petit que prévu | hybride gardé, échec publié, aucun réglage après coup | départager avec des données d'iPad |

## Expériences demandées par la spécification

E1 à E8 portent sur l'apprentissage d'une personne dans la durée. Elles exigent des semaines d'usage réel et **n'ont pas commencé**. Le journal des tentatives enregistre ce qu'il faut pour les mener.
