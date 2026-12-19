# Architecture

Ce document décrit la version 1. Les couches ajoutées ensuite (validation acoustique, journal, révisions) sont dans [v2/ARCHITECTURE.md](v2/ARCHITECTURE.md).

```
micro ─ getUserMedia (sans annulation d'écho, réduction de bruit ni gain automatique)
  └─ AudioWorklet  public/capture-worklet.js   blocs de 512 échantillons, datés sur l'horloge audio
       └─ MessagePort direct (secours : relais par la page)
            └─ Worker  src/audio/analysis.worker.ts
                 └─ AnalysisPipeline  src/audio/dsp/pipeline.ts
                      ├─ hauteur   pitch.ts    NSDF de McLeod par FFT, fenêtre 2048 (4096 pour l'accordeur)
                      ├─ attaque   onset.ts    flux spectral, seuil médian adaptatif
                      └─ notes     tracker.ts  confirmation, octaves, résonances, corrections
                           └─ événements « note » ─ src/practice/ ─ src/activities/
```

| Dossier | Rôle |
|---|---|
| `src/audio/dsp/` | Analyse pure, sans navigateur : testable et mesurable dans Node |
| `src/audio/` | Micro, reprise après interruption, horloges, transport, synthèse, percussions, calibrage |
| `src/music/` | Théorie et lecture des tablatures écrites en texte |
| `src/data/` | Morceaux, cours, IndexedDB, sauvegarde |
| `src/practice/` | Jugement des notes et du rythme, difficulté adaptative |
| `src/activities/`, `src/screens/`, `src/ui/` | Exercices, écrans, composants |

## Choix liés à WebKit

Plusieurs viennent de signalements publics, non reproduits ici. Ils sont à confirmer sur un iPad.

| Comportement signalé | Parade dans `src/audio/engine.ts` |
|---|---|
| `AudioContext` bloqué à « interrupted » ([273511](https://bugs.webkit.org/show_bug.cgi?id=273511)) | Bouton de reprise ; contexte recréé s'il ne repart pas |
| Micro muet après une remise à zéro des services audio ([319706](https://bugs.webkit.org/show_bug.cgi?id=319706), corrigé depuis) | Surveillance des trames, relance, puis message clair |
| Son dégradé quand le micro est ouvert ([311451](https://bugs.webkit.org/show_bug.cgi?id=311451), [326286](https://bugs.webkit.org/show_bug.cgi?id=326286)) | Traitements de voix coupés ; micro fermé hors des exercices |
| Volume réduit pendant la capture ([218012](https://bugs.webkit.org/show_bug.cgi?id=218012), clos) | `audioSession` en lecture dès que le micro est fermé |
| Horloges de la page et du son distinctes | Tout est daté sur l'horloge audio ; l'affichage la suit par `SmoothClock` |

Le micro n'est annoncé prêt qu'après huit trames analysées. Si la voie directe vers le Worker ne livre rien en trois secondes, le relais prend la suite.

## Ajouter la reconnaissance des accords grattés

Le contrat existe, sans implémentation : `PolyphonicAnalyzer` et `PolyphonicFrame` dans `src/audio/dsp/types.ts`.
`AnalysisPipeline` accepte déjà une option `polyphonic` et lui passe les mêmes échantillons, datés de la même façon.

1. **Vérifier un accord attendu**, plutôt que deviner un accord quelconque : chroma sur 8192 échantillons, comparée aux notes du diagramme.
   C'est plus sûr, et c'est ce dont un exercice a besoin.
2. **Mesurer avant d'afficher** : les accompagnements de GuitarSet (`comp`) servent de banc. Garder des joueurs réservés, comme pour les notes.
3. **Juger corde par corde** (étouffée, oubliée) seulement si les mesures le permettent.
4. Un petit modèle embarqué (ONNX ou WebGPU) reste possible derrière le même contrat, s'il tient hors connexion et en temps réel sur iPad.

Tant que l'étape 2 n'est pas concluante, l'interface continue de dire que les accords grattés ne sont pas reconnus.

## Étendre l'évaluation du rythme

`TimedMatcher` associe déjà les attaques à une grille et `summarizeTiming` en tire l'avance, le retard et la régularité.

- **Rythmes grattés** : l'attaque est détectée sans la hauteur. Il suffit d'un mode qui ignore la note et garde l'instant.
- **Sens du médiator et accents** : énergie et répartition spectrale des premières millisecondes, à mesurer d'abord.
- **Durée des notes et silences** : la fin de note est connue du suivi ; il manque un jugement et un corpus annoté.
