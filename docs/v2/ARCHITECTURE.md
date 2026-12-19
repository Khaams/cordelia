# Architecture de la version 2

Règle principale : **remplacer le détecteur audio ne doit rien changer au moteur pédagogique.** Chaque couche ne connaît que le contrat de la précédente.

```
micro → AudioWorklet → Worker
                         │  1. signal        filtres, tampon                     src/audio/dsp/pipeline.ts
                         │  2. hauteur       McLeod, attaques, suivi de notes    pitch.ts, onset.ts, tracker
                         │  3. validation    guitare, voix ou autre ?            validator.ts, activity.ts
                         ▼
                    NoteEvent + AcousticObservation        ← contrat acoustique (dsp/types.ts)
                         │
                         │  4. jugement      note demandée, remplacée, oubliée   src/practice/evaluators.ts
                         ▼
                       Attempt                              ← contrat pédagogique (practice/attempts.ts)
                         │
                         │  5. journal       historique local, versionné         src/data/journal.ts
                         │  6. compétences   aide, autonomie, rétention          src/practice/adaptive.ts
                         │  7. révisions     quoi revoir, et pourquoi            src/practice/review.ts
                         ▼
                      écrans
```

## Les deux contrats

**`AcousticObservation`**, attaché à chaque note : instant, hauteur, confiances (attaque, hauteur, guitare, parole), marge au-dessus du bruit et une `validity` parmi `valid`, `uncertain`, `contaminated`, `non-instrumental`, `silence`. Les confiances servent à ordonner et à seuiller. Ce ne sont **pas** des probabilités calibrées.

**`Attempt`**, déclaré par une activité : compétences *sollicitées*, compétences *réellement évaluées*, aide reçue, résultat (`reussi`, `echoue`, `non-evaluable`), nature de l'erreur. Le contexte, la séance et le rang sont ajoutés à l'enregistrement.

Une activité ne voit jamais de spectre ; le moteur de compétences ne voit jamais de note.

## Qui décide quoi en cas de doute

| Observation | Note attendue | Autre note |
|---|---|---|
| `valid` | réussite créditée | erreur, après 200 ms sans correction |
| `uncertain`, `contaminated` | l'exercice avance, rien n'est crédité | ignorée |
| `non-instrumental` | ignorée | ignorée |

Au tempo, une note absente pendant qu'un son étranger domine est `non-evaluable`, pas oubliée. Si plus de 40 % des notes d'un passage n'ont pas pu être jugées, ni le tempo ni la compétence « morceau » ne changent.

## Données

Base IndexedDB `cordelia`, version 2.

| Magasin | Contenu |
|---|---|
| `settings`, `skills`, `lessons`, `sessions`, `riffs` | comme en V1, enrichis |
| `attempts` | journal, index par date, séance et compétence évaluée |
| `paused` | exercices interrompus, 6 au plus, 30 jours |
| `archive` | copie intégrale des données V1 avant migration |

La migration a lieu dans la transaction de mise à niveau : une erreur laisse la base en version 1, intacte. Les fichiers de sauvegarde de version 1 restent importables. Conservation du journal : 400 jours et 60 000 tentatives. Aucun son n'est enregistré.

## Dépendances entre couches

- `src/audio/dsp/` ne dépend d'aucune API du navigateur : il tourne tel quel dans Node pour les bancs d'essai.
- `src/practice/` n'importe de l'audio que des **types** et le seuil `FOREIGN`.
- Le modèle acoustique est un fichier TypeScript généré (`activity-model.ts`, 53 Ko), sans bibliothèque d'apprentissage.
