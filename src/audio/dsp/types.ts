/**
 * Contrats du moteur d'analyse. Tout ce dossier est pur (ni DOM ni Web Audio) :
 * il tourne à l'identique dans le Web Worker, dans Vitest et dans les bancs de mesure Node.
 */

/** Estimation brute sur une fenêtre. `freq` vaut 0 quand aucune hauteur fiable n'est trouvée. */
export interface PitchEstimate {
  freq: number;
  /** Périodicité normalisée, de 0 (bruit) à 1 (parfaitement périodique). */
  clarity: number;
}

export interface MonophonicDetector {
  readonly windowSize: number;
  detect(window: Float32Array): PitchEstimate;
}

/** Trame émise à chaque pas d'analyse. Les temps sont exprimés sur l'horloge de l'AudioContext. */
export interface PitchFrame {
  /** Instant du dernier échantillon analysé (s). */
  time: number;
  freq: number;
  /** Numéro MIDI fractionnaire (69 = la 440). 0 si non voisé. */
  midi: number;
  clarity: number;
  /** Niveau RMS de la fin de fenêtre (dBFS). */
  db: number;
  /** Seuil de bruit adaptatif (dBFS). */
  gateDb: number;
  onset: boolean;
}

/**
 * Que vaut cette observation ?
 * - `valid` : une corde pincée, exploitable par le moteur pédagogique ;
 * - `uncertain` : peut-être une corde, les indices ne suffisent pas ;
 * - `contaminated` : un son étranger couvre la guitare au même moment ;
 * - `non-instrumental` : voix, bruit, musique ;
 * - `silence` : rien d'audible.
 * Seule `valid` peut devenir une réussite ou une erreur.
 */
export type Validity = 'valid' | 'uncertain' | 'contaminated' | 'non-instrumental' | 'silence';

/** Contrat entre l'analyse du son et l'évaluation musicale. Les confiances sont des scores, pas des probabilités calibrées. */
export interface AcousticObservation {
  /** Instant de l'attaque (s, horloge AudioContext). */
  timestamp: number;
  detectedMidi?: number;
  onsetConfidence?: number;
  pitchConfidence?: number;
  guitarConfidence?: number;
  speechConfidence?: number;
  estimatedSnrDb?: number;
  validity: Validity;
}

export interface NoteEvent {
  type: 'note';
  midi: number;
  /** Écart à la note tempérée (cents). */
  cents: number;
  /** Instant estimé de l'attaque (s, horloge AudioContext). */
  onsetTime: number;
  /** Instant auquel la note a été confirmée : `confirmedTime - onsetTime` = latence algorithmique. */
  confirmedTime: number;
  clarity: number;
  db: number;
  /** Vrai si la hauteur a changé sans attaque détectée (liaison, hammer-on). */
  legato: boolean;
  /** Vrai si cet événement corrige la lecture précédente de la même attaque : il la remplace. */
  revises?: boolean;
  /** Avis de la validation acoustique. Absent si elle est désactivée. */
  observation?: AcousticObservation;
}

export interface NoteOffEvent { type: 'off'; midi: number; time: number }
export interface OnsetEvent { type: 'onset'; time: number; strength: number }
export type AnalysisEvent = NoteEvent | NoteOffEvent | OnsetEvent;

/** Grandeurs déjà calculées sur une trame, partagées avec la validation : rien n'est recalculé. */
export interface FrameAnalysis {
  /** Signal filtré récent, l'échantillon le plus neuf à la fin (au moins 93 ms). */
  window: Float32Array;
  /** Force de l'attaque : 0 sans attaque, > 1 au-dessus du seuil. */
  strength: number;
  /** Spectre d'amplitude des 21 dernières millisecondes et largeur d'une raie (Hz). */
  magnitude: Float32Array;
  binHz: number;
}

/** Étape placée entre le suivi de notes et l'évaluation musicale : elle annote ou retarde les notes, sans jamais changer leur hauteur. */
export interface ObservationValidator {
  reset(): void;
  /** @returns événements à publier maintenant. */
  push(frame: PitchFrame, analysis: FrameAnalysis, events: AnalysisEvent[]): AnalysisEvent[];
}

/* ---------- Points d'extension (non implémentés dans le MVP) ---------- */

export interface PolyphonicFrame {
  time: number;
  /** Hauteurs simultanées avec leur saillance. */
  pitches: ReadonlyArray<{ midi: number; salience: number }>;
  /** Profil de classes de hauteurs (12 valeurs, do = 0). */
  chroma: Float32Array;
}

/**
 * Contrat d'un futur analyseur polyphonique (accords grattés). Aucune implémentation n'est
 * fournie : `AnalysisPipeline` l'accepte en option et l'interface n'annonce la capacité
 * « accords grattés » que si un analyseur est réellement enregistré.
 */
export interface PolyphonicAnalyzer {
  readonly id: string;
  readonly windowSize: number;
  analyze(window: Float32Array, time: number): PolyphonicFrame;
  reset(): void;
}
