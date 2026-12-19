import { engine } from './engine.ts';

/** Position dans le morceau <-> temps audio. Pur, donc testable. */
export const beatAt = (time: number, start: number, bpm: number): number => ((time - start) * bpm) / 60;
export const timeOfBeat = (beat: number, start: number, bpm: number): number => start + (beat * 60) / bpm;

export type StepCallback = (step: number, time: number) => void;

/**
 * Séquenceur à anticipation : chaque pas est programmé sur l'horloge audio, jamais joué « maintenant ».
 * Un retard de l'interface inférieur à HORIZON est donc inaudible.
 */
export class Transport {
  static readonly HORIZON = 0.2;
  bpm: number;
  startTime = 0;
  running = false;
  private readonly stepsPerBeat: number;
  private readonly onStep: StepCallback;
  private next = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(o: { bpm: number; stepsPerBeat?: number; onStep: StepCallback }) {
    this.bpm = o.bpm;
    this.stepsPerBeat = o.stepsPerBeat ?? 1;
    this.onStep = o.onStep;
  }

  start(delay = 0.12): void {
    this.stop();
    this.startTime = engine.now + delay;
    this.next = 0;
    this.running = true;
    this.timer = setInterval(() => this.pump(), 25);
    this.pump();
  }
  stop(): void {
    clearInterval(this.timer);
    this.running = false;
  }
  /** Change le tempo sans saut : la position musicale courante est conservée. */
  setBpm(bpm: number): void {
    if (this.running) {
      const t = engine.now, beat = beatAt(t, this.startTime, this.bpm);
      this.startTime = t - (beat * 60) / bpm;
    }
    this.bpm = bpm;
  }
  /** Temps musical entendu en ce moment (peut être négatif pendant le décompte). */
  get beat(): number { return beatAt(engine.audibleTime(), this.startTime, this.bpm); }

  private pump(): void {
    const now = engine.now;
    for (;;) {
      const time = timeOfBeat(this.next / this.stepsPerBeat, this.startTime, this.bpm);
      if (time > now + Transport.HORIZON) return;
      if (time > now - 0.02) this.onStep(this.next, Math.max(time, now)); // un pas trop en retard est sauté, pas entassé
      this.next++;
    }
  }
}
