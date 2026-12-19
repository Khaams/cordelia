import type { Validity } from '../audio/dsp/types.ts';
import type { Sensitivity } from '../audio/dsp/validator.ts';

/** Une note entendue pendant le réglage. */
export interface Heard { validity: Validity; guitar: number; snrDb: number }
export interface RoomSample {
  /** Bruit ambiant médian (dBFS), micro ouvert, personne ne joue. */
  noiseDb: number;
  /** Notes acceptées à tort pendant le silence. */
  falseQuiet: number;
  played: readonly Heard[];
  /** Niveau de crête pendant le jeu (0 à 1). */
  peak: number;
  /** Parole sans guitare : durée et notes acceptées à tort. */
  speech?: { seconds: number; accepted: number; rejected: number };
  /** Guitare jouée pendant que l'on parle. */
  both?: readonly Heard[];
}
export interface RoomReport { sensitivity: Sensitivity; marginDb: number; recognised: number; advice: string[]; lines: string[] }

const median = (v: readonly number[]): number => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]! : 0);
const share = (v: readonly Heard[]): number => (v.length ? v.filter((h) => h.validity === 'valid').length / v.length : 0);

/**
 * Réglage conseillé à partir de mesures prises dans la pièce. Règles simples et lisibles, choisies à la main :
 * elles ne modifient que le niveau d'exigence, jamais le détecteur lui-même.
 */
export function assessRoom(s: RoomSample): RoomReport {
  const marginDb = median(s.played.map((h) => h.snrDb)), recognised = share(s.played), advice: string[] = [];
  const perMinute = s.speech ? (s.speech.accepted / Math.max(1, s.speech.seconds)) * 60 : 0;
  let sensitivity: Sensitivity = 'equilibre';
  if (perMinute > 4 || s.falseQuiet > 0) sensitivity = 'strict';
  else if (s.played.length >= 4 && recognised < 0.8 && s.noiseDb < -50 && median(s.played.map((h) => h.guitar)) >= 0.5) sensitivity = 'souple';
  if (s.played.length < 4) advice.push('Trop peu de notes entendues pour conclure. Recommence en jouant plus près de l’iPad, une corde à la fois.');
  else if (marginDb < 12) advice.push('Ta guitare sort à peine du bruit ambiant. Rapproche l’iPad, micro tourné vers la rosace.');
  if (s.peak >= 0.98) advice.push('Le micro sature. Éloigne un peu l’iPad ou joue moins fort.');
  if (s.noiseDb > -40) advice.push('La pièce est bruyante en continu. Éloigne l’iPad du ventilateur, de la fenêtre ou de l’enceinte.');
  const percent = (v: number): string => `${Math.round(v * 100)} %`;
  return {
    sensitivity, marginDb, recognised, advice,
    lines: [
      `Bruit ambiant ${Math.round(s.noiseDb)} dB, notes acceptées à tort dans le silence : ${s.falseQuiet}`,
      `Guitare seule : ${s.played.length} notes entendues, ${percent(recognised)} reconnues, ${Math.round(marginDb)} dB au-dessus du seuil, crête ${percent(s.peak)}`,
      ...(s.speech ? [`Parole seule : ${s.speech.accepted} notes acceptées à tort et ${s.speech.rejected} écartées en ${Math.round(s.speech.seconds)} s, soit ${perMinute.toFixed(1)} fausses notes par minute`] : []),
      ...(s.both ? [`Guitare et parole : ${s.both.length} notes entendues, ${percent(share(s.both))} reconnues`] : []),
      `Écoute conseillée : ${{ souple: 'souple', equilibre: 'équilibrée', strict: 'stricte' }[sensitivity]}`,
    ],
  };
}
