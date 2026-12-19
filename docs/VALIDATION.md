# Validé, et à essayer sur un iPad

Quatre niveaux de preuve, du plus faible au plus fort :

- **PC** : Chromium ou WebKit de Playwright sous Windows, détection mesurée dans Node.
- **WebKit Apple** : WebKit de Playwright sous macOS 26, avec Web Audio, lancé par GitHub à chaque envoi. Le site n'est publié que si ces tests passent.
- **Simulateur** : Safari 26.5 sur un iPad Pro 13 pouces simulé par Xcode, lancé par GitHub quand le code change.
- **iPad** : un appareil physique. **Rien n'a encore été essayé à ce niveau.**

Le WebKit de Playwright pour Windows est compilé sans Web Audio : les tests audio y sont ignorés, et non réussis.

## Validé automatiquement

| Point | PC | WebKit Apple |
|---|---|---|
| Détection sur de vrais enregistrements de guitare | Oui, [mesures](TESTS-AUDIO.md) | Même code, non remesuré |
| Accordeur, de la page à l'affichage des cents | Chromium | Oui |
| Leçon, chasse aux notes, tablature en tempo | Chromium | Oui |
| Première note entendue dès l'ouverture du micro | Chromium | Oui |
| Calibrage de la latence | Chromium, retard simulé | Oui, retard simulé |
| Reprise après coupure du micro, micro refusé | Chromium, coupure simulée | Oui, coupure simulée |
| Micro fermé en quittant l'exercice | Chromium | Oui |
| Traitements de voix coupés à l'ouverture du micro | Chromium | Non testé |
| Rechargement sans connexion | Chromium et WebKit | Oui |
| Progression conservée, export et import | Chromium et WebKit | Oui |
| Mise à jour proposée sans être imposée, progression gardée | Chromium et WebKit | Oui |
| Portrait, paysage et cibles tactiles | Chromium et WebKit | Oui |
| Aucune requête vers un autre site | Chromium et WebKit | Oui |

Dans ces tests, une guitare virtuelle remplace le micro : un vrai flux audio passe par le code de production,
mais ni la capsule, ni la pièce, ni le haut-parleur ne sont testés.

Les suites Chromium et WebKit passent aussi sur le site publié, en HTTPS.

## Sur simulateur d'iPad, dans Safari 26.5

Essai du 19 décembre 2026 ([script](../tests/ipad/simulator.ts)), avec la guitare virtuelle.

| Point | Résultat |
|---|---|
| Fonctions nécessaires présentes : AudioWorklet, micro, `audioSession`, écran allumé, stockage persistant, service worker, partage de fichiers | Oui |
| Chaîne audio complète, du flux micro à l'affichage | Oui |
| Accordeur, lu dans la page toutes les 50 ms | 8 notes sur 8, médiane à 1 cent près, aucune autre note affichée |
| Chasse aux notes | 12 notes sur 12 |
| Rechargement, serveur éteint | Oui, police et styles compris |
| Affichage en portrait | Vérifié sur captures |
| **Toucher des boutons** | **Non concluant.** Le pilote de Safari n'envoie pas la fin du toucher ; une page témoin sans rien de Cordelia montre le même défaut. Les boutons y sont donc actionnés par script |
| **Démarrage du son par un geste** | **Non testé** : l'essai autorise la lecture automatique |

Le toucher est vérifié séparément, avec de vrais événements tactiles, dans WebKit sous macOS et dans Chromium.

## À essayer sur l'iPad

Compte une vingtaine de minutes, guitare en main. **Progrès → Diagnostic** affiche les mesures et permet de les copier.

| # | Essai | Attendu |
|---|---|---|
| 1 | Installer par Partager → Sur l'écran d'accueil, puis ouvrir l'icône | Plein écran, sans barre de Safari |
| 2 | Couper le réseau, fermer puis rouvrir l'application | Tout s'ouvre et le son fonctionne |
| 3 | Toucher **Activer le micro** et accepter | L'accordeur s'affiche en une ou deux secondes, dès la première touche |
| 4 | Accorder les six cordes ; comparer à un autre accordeur | Même note, écart de 2 ou 3 cents au plus |
| 5 | Jouer mi grave à vide, dix fois, à un mètre | Mi2 à chaque fois, jamais mi3 |
| 6 | Lancer le calibrage, trois fois | Trois valeurs proches, à 15 ms près |
| 7 | Jouer « Ode à la joie » en tempo | Les notes jouées sur le temps ne sont pas comptées en retard |
| 8 | Recevoir un appel ou appeler Siri pendant un exercice | L'exercice propose de reprendre, puis entend de nouveau |
| 9 | Verrouiller l'iPad 30 secondes, puis revenir | Même résultat |
| 10 | Laisser l'iPad sur son support pendant un long morceau | L'écran reste allumé |
| 11 | Écouter le métronome, micro ouvert puis fermé | Volume suffisant, sans grésillement |
| 12 | Passer en mode silencieux | Noter si le métronome s'entend encore |
| 13 | Brancher un casque Bluetooth | Noter le retard ; refaire le calibrage en filaire ou sur haut-parleur |
| 14 | Exporter une sauvegarde, puis l'importer | Le fichier s'enregistre dans Fichiers et la progression revient |
| 15 | Lire les consignes à 1,5 m, en portrait et en paysage | Notes et cases lisibles |

Pour signaler un problème : copier le diagnostic et ouvrir une « issue » sur le dépôt. Il contient la version du navigateur
et les mesures audio, mais aucun son.

## Limites à connaître

- Le Bluetooth ajoute un retard trop variable pour juger le rythme : préférer le haut-parleur ou un casque filaire.
- Si l'iPad refuse de garder l'écran allumé, l'application l'indique en haut de l'exercice.
- Les accords grattés ne sont pas reconnus.
