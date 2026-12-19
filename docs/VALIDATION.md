# Validé, et à essayer sur un iPad

Trois niveaux de preuve, du plus faible au plus fort :

- **PC** : Chromium ou WebKit de Playwright sous Windows, détection mesurée dans Node.
- **WebKit Apple** : WebKit sous macOS et Safari sur simulateur d'iPad, lancés par GitHub à chaque envoi.
- **iPad** : un appareil physique. **Rien n'a encore été essayé à ce niveau.**

Le WebKit de Playwright pour Windows est compilé sans Web Audio : les tests audio y sont ignorés, et non réussis.

## Validé automatiquement

| Point | PC | WebKit Apple |
|---|---|---|
| Détection sur de vrais enregistrements de guitare | Oui, [mesures](TESTS-AUDIO.md) | Même code, non remesuré |
| Accordeur, de la page à l'affichage des cents | Chromium | À compléter |
| Leçon, chasse aux notes, tablature en tempo | Chromium | À compléter |
| Première note entendue dès l'ouverture du micro | Chromium | À compléter |
| Calibrage de la latence | Chromium, retard simulé | À compléter |
| Reprise après coupure du micro, micro refusé | Chromium, coupure simulée | À compléter |
| Micro fermé en quittant l'exercice | Chromium | À compléter |
| Traitements de voix coupés à l'ouverture du micro | Chromium | À compléter |
| Rechargement sans connexion | Chromium et WebKit | À compléter |
| Progression conservée, export et import | Chromium et WebKit | À compléter |
| Portrait, paysage et cibles tactiles | Chromium et WebKit | À compléter |
| Aucune requête vers un autre site | Chromium et WebKit | À compléter |

Dans ces tests, une guitare virtuelle remplace le micro : un vrai flux audio passe par le code de production,
mais ni la capsule, ni la pièce, ni le haut-parleur ne sont testés.

## À essayer sur l'iPad

Compte une vingtaine de minutes, guitare en main. **Progrès → Diagnostic** affiche les mesures et permet de les copier.

| # | Essai | Attendu |
|---|---|---|
| 1 | Installer par Partager → Sur l'écran d'accueil, puis ouvrir l'icône | Plein écran, sans barre de Safari |
| 2 | Couper le réseau, fermer puis rouvrir l'application | Tout s'ouvre et le son fonctionne |
| 3 | Accorder les six cordes ; comparer à un autre accordeur | Même note, écart de 2 ou 3 cents au plus |
| 4 | Jouer mi grave à vide, dix fois, à un mètre | Mi2 à chaque fois, jamais mi3 |
| 5 | Lancer le calibrage, trois fois | Trois valeurs proches, à 15 ms près |
| 6 | Jouer « Ode à la joie » en tempo | Les notes jouées sur le temps ne sont pas comptées en retard |
| 7 | Recevoir un appel ou appeler Siri pendant un exercice | L'exercice propose de reprendre, puis entend de nouveau |
| 8 | Verrouiller l'iPad 30 secondes, puis revenir | Même résultat |
| 9 | Laisser l'iPad sur son support pendant un long morceau | L'écran reste allumé |
| 10 | Écouter le métronome, micro ouvert puis fermé | Volume suffisant, sans grésillement |
| 11 | Passer en mode silencieux | Noter si le métronome s'entend encore |
| 12 | Brancher un casque Bluetooth | Noter le retard ; refaire le calibrage en filaire ou sur haut-parleur |
| 13 | Exporter une sauvegarde, puis l'importer | Le fichier s'enregistre dans Fichiers et la progression revient |
| 14 | Lire les consignes à 1,5 m, en portrait et en paysage | Notes et cases lisibles |

Pour signaler un problème : copier le diagnostic et ouvrir une « issue » sur le dépôt. Il contient la version du navigateur
et les mesures audio, mais aucun son.

## Limites à connaître

- Le Bluetooth ajoute un retard trop variable pour juger le rythme : préférer le haut-parleur ou un casque filaire.
- Si l'iPad refuse de garder l'écran allumé, l'application l'indique en haut de l'exercice.
- Les accords grattés ne sont pas reconnus.
