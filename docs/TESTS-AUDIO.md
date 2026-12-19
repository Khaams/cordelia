# Mesures de la détection audio

Mesures du 19 décembre 2026, sur PC (Node 24). Le code mesuré est celui de l'application : `src/audio/dsp/` est pur
et tourne à l'identique dans le Worker, les tests et les bancs de mesure.

**Aucune de ces mesures ne vient du micro d'un iPad.** Voir [VALIDATION.md](VALIDATION.md).

## Vrai jeu de guitare : GuitarSet

[GuitarSet](https://zenodo.org/records/3371780) (Xi et al., ISMIR 2018, CC BY 4.0) : guitare acoustique au microphone, annotée note par note.
Réglages faits sur les joueurs 00, 01 et 02 ; résultats sur les joueurs 03, 04 et 05, **jamais utilisés pour régler**.
Seules les notes isolées comptent : la détection est monophonique.

| Joueur | Notes | Justes | Octave fausse | Manquées | Justes, notes ≥ 250 ms | Octave fausse, ≥ 250 ms |
|---|---|---|---|---|---|---|
| 03 | 2 099 | 92,5 % | 0,76 % | 4,7 % | 98,1 % (n = 572) | 0,52 % |
| 04 | 2 149 | 90,3 % | 0,70 % | 5,8 % | 96,0 % (n = 580) | 0,52 % |
| 05 | 1 973 | 96,3 % | 0,25 % | 1,9 % | 99,3 % (n = 555) | 0,18 % |

Ce sont des solos rapides de guitaristes confirmés, plus durs que les exercices d'un débutant. Les notes de 250 ms et plus
sont les plus proches de l'usage réel.

Avec 24 dB de moins, sur les joueurs de réglage, les notes ≥ 250 ms restent justes à 93,4 %, 94,7 % et 97,8 %
(95,5 %, 97,1 % et 98,1 % au niveau d'origine).

## Notes isolées : université de l'Iowa

[Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html), usage libre : 86 notes tenues ; 3 fichiers écartés, car leur découpage était ambigu.

- Première note annoncée juste : 94,2 % (2 octaves fausses, 3 autres erreurs, aucune note manquée). À −30 dB : 96,5 %.
- Trames justes de 0,1 à 2,5 s après l'attaque : 81,2 %. Octave fausse : 3,5 %. Sans estimation : 15,3 %, surtout en fin de note.
- Stabilité : 95 % des écarts d'une trame à la suivante tiennent sous 3,0 cents (note médiane) et 7,8 cents (pire note).
  En mode accordeur, dont la fenêtre est deux fois plus longue : 2,3 cents.

## Latence

| Étape | Mesure |
|---|---|
| Attaque → note confirmée, GuitarSet | médiane 75 à 84 ms, 95e centile 128 à 139 ms |
| Attaque → note confirmée, Iowa | médiane 59 ms, 95e centile 102 ms |
| Calcul par trame de 11,6 ms, sur PC | 0,17 à 0,32 ms selon la charge |

Ces délais ne comptent ni l'entrée ni la sortie audio de l'appareil. Ils retardent l'affichage, pas le jugement du rythme :
l'attaque est datée sur l'horloge audio, à quelques millisecondes près, puis corrigée de l'aller-retour mesuré au calibrage.

Le calibrage joue des clics dans le haut-parleur et les réentend par le micro. Avec un retard imposé de 90 ms,
il mesure 108 à 116 ms dans Chromium sous Windows et 146 ms dans WebKit sous macOS. L'écart s'ajoute au retard imposé : c'est
probablement la latence propre au navigateur et au montage, que le calibrage doit justement compter.

## Signaux synthétiques (`tests/unit/detection.test.ts`)

Rejoués à chaque envoi : erreur sous 1 cent de ré2 à mi6 à 44,1 et 48 kHz, accordeur à 2 cents, fondamental affaibli de 20 dB,
saturation, bruit à 20 dB, ronflement secteur, vibrato, liaisons, notes répétées, tailles de blocs variables, clics du métronome.

## Défauts trouvés en mesurant

- **Sauts d'octave pendant l'extinction** : les harmoniques survivent au fondamental. Un saut vers un harmonique sans attaque est refusé.
- **Fausses notes graves** quand deux cordes se chevauchent : une chute d'une octave ou plus demande trois trames de confirmation en plus.
- **Double attaque à 96 kHz** : la fenêtre d'attaque suit désormais la fréquence d'échantillonnage.
- **Première note perdue** : le micro était annoncé prêt avant l'arrivée des premières trames. Une note jouée aussitôt échouait 15 fois sur 40 ;
  après correction, 0 fois sur 40. Deux tests le surveillent.

## Limites connues

- Une note à la fois. Un accord gratté peut donner une note isolée ou rien.
- Les notes de moins de 100 ms et les enchaînements très rapides sont les plus souvent manqués.
- Il reste de rares octaves fausses. Les exercices valident aussitôt une note juste, mais attendent 0,2 s avant de compter une faute.

## Refaire les mesures

Les enregistrements ne sont pas dans le dépôt.

1. GuitarSet : `annotation.zip` et `audio_mono-mic.zip` dans `.data/guitarset/`, puis `python scripts/prepare_guitarset.py`.
2. Iowa : fichiers mono de la guitare dans `.data/iowa/`.
3. `npm run bench` (joueurs de réglage), `bash scripts/bench.sh test` (joueurs réservés), `node scripts/bench-iowa.ts`.
