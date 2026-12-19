import type { AnalysisEvent, NoteEvent, PitchFrame } from './types.ts';

export interface TrackerOptions {
  /** Trames concordantes exigées pour confirmer une note après une attaque. */
  confirmFrames?: number;
  /** Idem sans attaque (liaison). */
  legatoFrames?: number;
  /** Idem quand le saut est une relation harmonique (octave, douzième), typique d'une erreur. */
  harmonicFrames?: number;
  minClarity?: number;
  /** Durée minimale (s) entre l'attaque et la première trame exploitable. */
  settle?: number;
  /** Idem quand la hauteur lue est celle de la note précédente, qui peut encore résonner. */
  settleSame?: number;
}

const HARMONIC_JUMPS = [12, 19, 24, 28, 31];
/** Une note confirmée peut être corrigée pendant ce délai (s) après son attaque. */
export const REVISION_WINDOW = 0.18;
const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Transforme un flux de trames en notes stables : confirmation, garde d'octave, extinction. */
export class NoteTracker {
  private readonly o: Required<TrackerOptions>;
  private current: NoteEvent | null = null;
  /** Dernière note éteinte : sa résonance qui réapparaît n'est pas une nouvelle note. */
  private faded: NoteEvent | null = null;
  private pendingOnset: number | null = null;
  private run: PitchFrame[] = [];
  private silent = 0;

  constructor(options: TrackerOptions = {}) {
    this.o = {
      confirmFrames: 3, legatoFrames: 5, harmonicFrames: 16, minClarity: 0.85,
      settle: 0.024, settleSame: 0.04, ...options,
    };
  }

  get note(): NoteEvent | null { return this.current; }

  reset(): void {
    this.current = null;
    this.faded = null;
    this.pendingOnset = null;
    this.run = [];
    this.silent = 0;
  }

  push(f: PitchFrame, onsetTime?: number): AnalysisEvent[] {
    const out: AnalysisEvent[] = [];
    if (f.onset) {
      this.pendingOnset = onsetTime ?? f.time;
      this.run = [];
      out.push({ type: 'onset', time: this.pendingOnset, strength: 1 });
    }
    const voiced = f.freq > 0 && f.clarity >= this.o.minClarity && f.db > f.gateDb;
    if (!voiced) {
      this.run = [];
      if (++this.silent >= 6) {
        if (this.current) {
          out.push({ type: 'off', midi: this.current.midi, time: f.time });
          this.faded = this.current;
        }
        this.current = null;
        if (this.pendingOnset !== null && f.time - this.pendingOnset > 0.35) this.pendingOnset = null;
      }
      return out;
    }
    this.silent = 0;

    const rounded = Math.round(f.midi);
    const since = this.pendingOnset === null ? Infinity : f.time - this.pendingOnset;
    if (since < this.o.settle) return out;
    if (since < this.o.settleSame && this.current && rounded === this.current.midi) return out;

    // La série ne contient que des trames à moins de 60 cents de sa médiane.
    if (this.run.length && Math.abs(f.midi - median(this.run.map((r) => r.midi))) > 0.6) this.run = [];
    this.run.push(f);
    if (this.run.length > 24) this.run.shift();

    const pitch = median(this.run.map((r) => r.midi));
    const midi = Math.round(pitch);
    let needed: number;
    if (this.pendingOnset !== null) {
      // Deux notes qui se chevauchent ont une période commune grave et fictive : un grand saut vers le bas doit durer.
      const before = this.current ?? this.faded;
      needed = this.o.confirmFrames + (before && midi <= before.midi - 12 ? 3 : 0);
    }
    else if (!this.current) needed = this.o.legatoFrames;
    else {
      const jump = pitch - this.current.midi;
      if (Math.abs(jump) < 0.7) return out; // même note, vibrato ou léger désaccord
      // Monter d'une octave ou d'une douzième sans attaque : le fondamental s'éteint avant ses harmoniques.
      // Juste après l'attaque, en revanche, la première lecture peut être fausse : on la laisse se corriger.
      const fresh = f.time - this.current.onsetTime < REVISION_WINDOW;
      if (!fresh && HARMONIC_JUMPS.includes(midi - this.current.midi)) return out;
      needed = fresh ? this.o.confirmFrames : HARMONIC_JUMPS.includes(this.current.midi - midi) ? this.o.harmonicFrames : this.o.legatoFrames;
    }
    if (this.run.length < needed) return out;
    if (this.pendingOnset === null && !this.current && this.faded && f.db < this.faded.db + 3) {
      const jump = midi - this.faded.midi;
      if (jump === 0 || HARMONIC_JUMPS.includes(jump)) return out;
    }

    const event: NoteEvent = {
      type: 'note',
      midi,
      cents: (pitch - midi) * 100,
      onsetTime: this.pendingOnset ?? this.run[0]!.time,
      confirmedTime: f.time,
      clarity: median(this.run.map((r) => r.clarity)),
      db: f.db,
      legato: this.pendingOnset === null,
    };
    if (event.legato && this.current && f.time - this.current.onsetTime < REVISION_WINDOW) {
      event.revises = true;
      event.onsetTime = this.current.onsetTime;
    }
    this.current = event;
    this.faded = null;
    this.pendingOnset = null;
    out.push(event);
    return out;
  }
}
