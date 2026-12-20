# Cordelia

Application web gratuite pour apprendre la guitare en autodidacte, pensée d'abord pour l'iPad.
Elle écoute la guitare par le micro, s'installe sur l'écran d'accueil et fonctionne sans connexion.

**Ouvrir l'application : https://khaams.github.io/cordelia/**

Aucun compte, aucun abonnement, aucun serveur. Le son est analysé sur l'appareil ; il n'est ni enregistré ni envoyé.
Une règle de sécurité du navigateur (CSP `connect-src 'self'`) interdit à la page de contacter un autre site.

**Version 2, alpha** : résistance à la voix et au bruit, mesures plus honnêtes, journal local, reprise des exercices. Mesurée sur ordinateur, [pas encore sur un iPad physique](docs/v2/IPAD_VALIDATION.md). Voir les [nouveautés et limites](docs/v2/CHANGELOG.md).

## Installer sur l'iPad

1. Ouvrir l'adresse ci-dessus dans **Safari**.
2. Toucher **Partager**, puis **Sur l'écran d'accueil**.
3. Lancer Cordelia depuis son icône, toucher **Activer le micro** et accepter.
4. Dans **Progrès → Diagnostic**, lancer le calibrage une fois, sans casque.

L'installation compte : d'après WebKit, les données d'un site ouvert dans Safari peuvent être effacées après sept jours
d'utilisation du navigateur sans visite, ce qui ne vise pas les applications de l'écran d'accueil
([billet de WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/)).
Une sauvegarde s'exporte et s'importe dans l'écran **Progrès**.

## Ce que fait l'application

| Fonction | État |
|---|---|
| Accordeur chromatique et par corde | Fait |
| Reconnaissance des notes jouées une à une, de mi grave à mi aigu et au-delà | Fait |
| Cours de 8 semaines, 40 leçons | Fait |
| Tablatures animées, à ton rythme ou en tempo | Fait |
| Chasse aux notes adaptative sur le manche | Fait |
| Accords égrenés, corde par corde, avec diagrammes | Fait |
| Oreille : intervalles, plus haut ou plus bas, échos | Fait |
| Précision rythmique, avec calibrage de la latence | Fait |
| Métronome et boîte à rythmes | Fait |
| Improvisation sur accompagnement, composition d'un riff transcrit | Fait |
| Progression, révisions espacées, sauvegarde | Fait |
| **Accords grattés** (plusieurs notes à la fois) | **Non reconnus.** L'application le dit et n'affiche aucun faux résultat |

Les morceaux sont originaux ou du domaine public ; l'origine de chacun est indiquée à l'écran.

## Ce qui est vérifié, et ce qui ne l'est pas

- [docs/VALIDATION.md](docs/VALIDATION.md) sépare ce qui est testé de ce qui demande un iPad physique, avec la liste des essais à faire.
- [docs/TESTS-AUDIO.md](docs/TESTS-AUDIO.md) donne les mesures de la détection sur de vrais enregistrements de guitare.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) décrit la chaîne audio et les extensions prévues.

## Développer

Node 22 ou plus récent.

```sh
npm ci
npm run dev        # http://localhost:5173
npm test           # tests unitaires
npm run build      # vérifie les types, puis construit dans dist/
npx playwright install chromium webkit
npm run e2e        # tests dans les navigateurs, sur dist/
```

Le micro exige HTTPS ou `localhost`. Pour essayer sur un iPad, le plus simple est de publier.

La suite de navigateur attend un site construit sous `/cordelia/` : `SITE_PATH=cordelia npm run build`.
Elle se rejoue sur le site publié avec `CORDELIA_URL=https://khaams.github.io/cordelia/ npm run e2e`.

## Publier gratuitement sur GitHub Pages

Le dépôt se publie seul : chaque envoi sur `main` lance [site.yml](.github/workflows/site.yml), qui teste, construit et publie.

Pour publier ta propre copie :

1. Dupliquer le dépôt (**Fork**). Il doit être **public** : avec un compte gratuit, Pages n'accepte que les dépôts publics.
2. Dans **Actions**, accepter l'exécution des flux.
3. Dans **Settings → Pages → Build and deployment**, choisir la source **GitHub Actions**.
4. Dans **Actions → Tester et publier**, toucher **Run workflow**.

Le site apparaît sous `https://<compte>.github.io/<dépôt>/`. Le chemin suit le nom du dépôt sans réglage.

Une nouvelle version est proposée dans l'application par un bandeau ; elle ne s'installe jamais pendant un exercice.

## Licence

Code sous licence [MIT](LICENSE). Police Bricolage Grotesque sous SIL Open Font License 1.1.
