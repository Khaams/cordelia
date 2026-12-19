import { midiAt, type Position, type ScaleName, type StringNumber } from '../music/theory.ts';

export type Activity =
  | { kind: 'tune' }
  | { kind: 'hunt'; pool: Position[]; count: number }
  | { kind: 'tab'; score: string; mode: 'wait' | 'tempo' }
  | { kind: 'ear'; mode: 'direction' | 'interval'; intervals: number[]; count: number }
  | { kind: 'echo'; pool: Position[]; length: number; count: number }
  | { kind: 'chord'; chords: string[]; rounds: number }
  | { kind: 'jam'; root: number; scale: ScaleName; notes: number };

export interface Lesson { id: string; title: string; goal: string; tips: string[]; activity: Activity }
export interface Week { number: number; title: string; promise: string; lessons: Lesson[] }

const on = (string: StringNumber, ...frets: number[]): Position[] => frets.map((fret) => ({ string, fret }));
const S1 = on(1, 0, 1, 3), S2 = on(2, 0, 1, 3), S3 = on(3, 0, 2), S4 = on(4, 0, 2, 3), S5 = on(5, 0, 2, 3), S6 = on(6, 0, 1, 3);
const OPEN = ([1, 2, 3, 4, 5, 6] as const).flatMap((s) => on(s, 0));
const tab = (score: string, mode: 'wait' | 'tempo' = 'wait'): Activity => ({ kind: 'tab', score, mode });

export const CURRICULUM: readonly Week[] = [
  { number: 1, title: 'Premières vibrations', promise: 'Accorder sa guitare et faire sonner les six cordes.', lessons: [
    { id: 'w1-accord', title: 'Accorder la guitare', goal: 'Amener les six cordes dans la zone verte.',
      tips: ["Pose l'iPad à un mètre, l'écran face à toi.", 'Pince une seule corde, laisse-la sonner, puis tourne la mécanique lentement.', 'Trop bas : tends la corde. Trop haut : détends-la, puis remonte.'], activity: { kind: 'tune' } },
    { id: 'w1-cordes', title: 'Les six cordes', goal: 'Trouver chaque corde à vide sans hésiter.',
      tips: ['De la plus grave à la plus aiguë : mi, la, ré, sol, si, mi.', 'La 6e corde est la plus épaisse, la plus proche de ton visage.'], activity: { kind: 'hunt', pool: OPEN, count: 12 } },
    { id: 'w1-pouls', title: 'Le pouls', goal: 'Pincer une corde quatre fois, puis changer.',
      tips: ['Alterne index et majeur, ou aller et retour au médiator.', "L'application t'attend : vise un son net plutôt que rapide."], activity: tab('pulse') },
    { id: 'w1-oreille', title: 'Plus haut ou plus bas ?', goal: "Entendre le sens d'un mouvement.",
      tips: ['Ferme les yeux et chante les deux notes avant de répondre.'], activity: { kind: 'ear', mode: 'direction', intervals: [12, 7, 5, 4], count: 10 } },
    { id: 'w1-echelle', title: "L'échelle", goal: 'Traverser les six cordes, aller et retour.',
      tips: ['Garde la main droite au même endroit, au-dessus de la rosace.'], activity: tab('echelle') },
  ] },
  { number: 2, title: 'Cordes claires', promise: 'Jouer sa première mélodie sur les deux cordes aiguës.', lessons: [
    { id: 'w2-corde1', title: 'Mi, fa, sol', goal: 'Trois notes sur la 1re corde.',
      tips: ['Appuie juste derrière la frette, pas dessus.', 'Une case, un doigt : index en case 1, annulaire en case 3.'], activity: { kind: 'hunt', pool: S1, count: 12 } },
    { id: 'w2-marches', title: 'Trois marches', goal: 'Enchaîner les trois notes.', tips: ['Garde les doigts près des cordes entre deux notes.'], activity: tab('trois-marches') },
    { id: 'w2-corde2', title: 'Si, do, ré', goal: 'Trois notes sur la 2e corde.', tips: ['Cambre les phalanges pour ne pas toucher la 1re corde.'], activity: { kind: 'hunt', pool: [...S1, ...S2], count: 14 } },
    { id: 'w2-balancoire', title: 'La balançoire', goal: "Passer d'une corde à l'autre.", tips: ['Regarde la note suivante, pas celle que tu joues.'], activity: tab('balancoire') },
    { id: 'w2-ode', title: 'Ode à la joie', goal: 'Jouer la mélodie en entier.', tips: ['La petite note courte se joue juste avant la longue : « joi-ie ».'], activity: tab('ode') },
  ] },
  { number: 3, title: 'Le milieu du manche', promise: 'Ajouter les cordes de sol et de ré, et deux chansons.', lessons: [
    { id: 'w3-cordes34', title: 'Sol, la, ré, mi, fa', goal: 'Cinq notes de plus.', tips: ['Sur la 3e corde, la case 2 se joue au majeur.'], activity: { kind: 'hunt', pool: [...S3, ...S4], count: 14 } },
    { id: 'w3-lune', title: 'Au clair de la lune', goal: 'Jouer la chanson sur trois cordes.', tips: ['Chante les paroles : elles donnent le rythme.'], activity: tab('clair-lune') },
    { id: 'w3-echo', title: 'Écho', goal: "Rejouer ce que tu entends.", tips: ["Écoute jusqu'au bout, puis joue. La première note est affichée."], activity: { kind: 'echo', pool: [...S1, ...S2], length: 2, count: 8 } },
    { id: 'w3-jacques', title: 'Frère Jacques', goal: 'Tenir le tempo avec le métronome.', tips: ['Joue avec le clic, même si tu rates une note : ne t’arrête pas.'], activity: tab('frere-jacques', 'tempo') },
    { id: 'w3-maman', title: 'Ah ! vous dirai-je, maman', goal: 'Douze mesures sans s’arrêter.', tips: ['Les notes répétées se pincent deux fois : alterne les doigts.'], activity: tab('maman') },
  ] },
  { number: 4, title: 'Les basses', promise: 'Compléter la première position et jouer une gamme.', lessons: [
    { id: 'w4-cordes56', title: 'Mi, fa, sol, la, si, do', goal: 'Les notes graves.', tips: ['Pouce derrière le manche, en face du majeur.'], activity: { kind: 'hunt', pool: [...S5, ...S6], count: 14 } },
    { id: 'w4-cave', title: 'Descente à la cave', goal: 'Descendre jusqu’au mi grave.', tips: ['Les cordes graves demandent un pincement plus ferme.'], activity: tab('cave') },
    { id: 'w4-gamme', title: 'La gamme de do', goal: 'Monter et descendre une octave.', tips: ['Dis le nom des notes à voix haute.'], activity: tab('gamme-do') },
    { id: 'w4-mimineur', title: 'Deux accords égrenés', goal: 'Mi mineur et la mineur, corde par corde.', tips: ['Chaque corde doit sonner seule : si elle frise, rapproche le doigt de la frette.', "L'application vérifie les notes une par une. Elle ne reconnaît pas encore les accords grattés."], activity: { kind: 'chord', chords: ['Em', 'Am'], rounds: 2 } },
    { id: 'w4-manche', title: 'Toute la première position', goal: 'Les 17 notes, au hasard.', tips: ['Les notes qui te résistent reviennent plus souvent.'], activity: { kind: 'hunt', pool: [...S1, ...S2, ...S3, ...S4, ...S5, ...S6], count: 20 } },
  ] },
  { number: 5, title: 'Marcher et courir', promise: 'Jouer les croches et trois accords essentiels.', lessons: [
    { id: 'w5-croches', title: 'Marche et course', goal: 'Distinguer noires et croches.', tips: ['Noire : « marche ». Deux croches : « cou-rir ».'], activity: tab('croches', 'tempo') },
    { id: 'w5-araignee', title: "L'araignée", goal: 'Délier les quatre doigts.', tips: ['Laisse chaque doigt posé jusqu’au changement de corde.'], activity: tab('araignee') },
    { id: 'w5-accords', title: 'Do, sol, ré', goal: 'Trois accords majeurs égrenés.', tips: ['Place d’abord le doigt le plus grave.'], activity: { kind: 'chord', chords: ['C', 'G', 'D'], rounds: 2 } },
    { id: 'w5-intervalles', title: 'Tierce, quarte, quinte', goal: 'Nommer un écart à l’oreille.', tips: ['Quarte : le début de « La Marseillaise ». Quinte : « Ah ! vous dirai-je », le saut entre « vous » et « dirai ».'], activity: { kind: 'ear', mode: 'interval', intervals: [4, 5, 7], count: 12 } },
    { id: 'w5-saints', title: 'When the Saints', goal: 'La mélodie complète, en rythme.', tips: ['Chaque phrase commence après un silence : compte « un », puis joue.'], activity: tab('saints', 'tempo') },
  ] },
  { number: 6, title: 'La couleur du blues', promise: 'Improviser avec cinq notes.', lessons: [
    { id: 'w6-penta', title: 'Pentatonique de mi', goal: 'Apprendre la gamme en montant.', tips: ['Cinq notes seulement : elles sonnent toutes bien sur un fond en mi mineur.'], activity: tab('penta-mi') },
    { id: 'w6-rame', title: 'Rame de nuit', goal: 'Jouer un riff grave.', tips: ['Étouffe légèrement les cordes avec la paume droite.'], activity: tab('rame-nuit') },
    { id: 'w6-impro', title: 'Première improvisation', goal: 'Trente notes choisies par toi.', tips: ['Commence avec deux notes. Laisse des silences.', 'Mets un casque : le micro entendrait l’accompagnement.'], activity: { kind: 'jam', root: 4, scale: 'pentatonique mineure', notes: 30 } },
    { id: 'w6-blues', title: 'Blues du quai', goal: 'Tenir huit mesures.', tips: ['Main gauche en position 2 : index en case 2, annulaire en case 4.'], activity: tab('blues-quai', 'tempo') },
    { id: 'w6-echo', title: 'Écho bleu', goal: 'Rejouer trois notes de la gamme.', tips: ['Chante la phrase avant de la jouer.'], activity: { kind: 'echo', pool: [...on(3, 0, 2), ...on(2, 0, 3), ...on(1, 0, 3)], length: 3, count: 8 } },
  ] },
  { number: 7, title: 'Les arpèges', promise: 'Faire chanter les accords, une corde à la fois.', lessons: [
    { id: 'w7-veilleuse', title: 'Veilleuse', goal: 'Un arpège sur deux accords.', tips: ['Pouce pour les cordes graves ; index, majeur et annulaire pour les trois aiguës.'], activity: tab('arpege-veilleuse') },
    { id: 'w7-accords', title: 'Mi, la, ré mineur', goal: 'Trois accords de plus.', tips: ['La majeur : serre les trois doigts dans la même case.'], activity: { kind: 'chord', chords: ['E', 'A', 'Dm'], rounds: 2 } },
    { id: 'w7-green', title: 'Greensleeves', goal: 'Une mélodie à trois temps.', tips: ['Compte « UN, deux, trois » et appuie le premier temps.'], activity: tab('greensleeves') },
    { id: 'w7-lanternes', title: 'Quatre lanternes', goal: 'Quatre accords arpégés, en rythme.', tips: ['Prépare l’accord suivant sur la dernière note du précédent.'], activity: tab('arpege-quatre', 'tempo') },
    { id: 'w7-intervalles', title: 'Les intervalles, suite', goal: 'Distinguer majeur et mineur.', tips: ['La tierce mineure sonne plus sombre que la majeure.'], activity: { kind: 'ear', mode: 'interval', intervals: [2, 3, 4, 5, 7, 12], count: 14 } },
  ] },
  { number: 8, title: 'La traversée', promise: 'Réunir mélodie, arpège et improvisation.', lessons: [
    { id: 'w8-penta', title: 'La cinquième case', goal: 'La pentatonique de la, sans corde à vide.', tips: ['Index en case 5 sur toutes les cordes. Cette forme se déplace partout.'], activity: tab('penta-la') },
    { id: 'w8-grace', title: 'Amazing Grace', goal: 'Une mélodie lente et tenue.', tips: ['Laisse sonner chaque note jusqu’à la suivante.'], activity: tab('amazing-grace', 'tempo') },
    { id: 'w8-impro', title: 'Solo en la', goal: 'Quarante notes sur la gamme de blues.', tips: ['Répète une petite idée, puis change la fin.'], activity: { kind: 'jam', root: 9, scale: 'blues', notes: 40 } },
    { id: 'w8-revision', title: 'Le manche en entier', goal: 'Réviser les notes les plus fragiles.', tips: ['La sélection s’adapte à tes erreurs des huit semaines.'], activity: { kind: 'hunt', pool: [...S1, ...S2, ...S3, ...S4, ...S5, ...S6, ...on(1, 5, 7, 8), ...on(2, 5, 8), ...on(6, 5, 8), ...on(5, 5, 7)], count: 24 } },
    { id: 'w8-final', title: 'La traversée', goal: 'Le morceau final, au tempo.', tips: ['Tu as déjà joué chaque geste de ce morceau. Respire et lance-toi.'], activity: tab('final', 'tempo') },
  ] },
];

export const LESSONS: readonly Lesson[] = CURRICULUM.flatMap((w) => w.lessons);
export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
export const poolMidis = (pool: Position[]): number[] => pool.map(midiAt);
