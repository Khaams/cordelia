import { describe, expect, it } from 'vitest';
import { SmoothClock } from '../../src/audio/clock.ts';

describe('horloge lissée', () => {
  it('absorbe les paliers de currentTime : avance régulière, jamais en arrière, dérive inférieure à 12 ms', () => {
    const c = new SmoothClock(), quantum = 1024 / 48000;
    let previous = -Infinity, worstStep = 0, worstError = 0;
    for (let i = 0; i < 1200; i++) {
      const perf = 5000 + i * (1000 / 60), real = 3 + (i * (1 / 60)) * 1.0001; // dérive réaliste de 100 ppm
      const v = c.read(Math.floor(real / quantum) * quantum, perf);
      expect(v).toBeGreaterThanOrEqual(previous);
      if (i > 60) {
        worstStep = Math.max(worstStep, Math.abs(v - previous - 1 / 60));
        worstError = Math.max(worstError, Math.abs(v - real));
      }
      previous = v;
    }
    expect(worstStep).toBeLessThan(0.0025);
    expect(worstError).toBeLessThan(0.012);
  });
  it('se recale après une vraie coupure', () => {
    const c = new SmoothClock();
    c.read(10, 1000);
    expect(c.read(10.016, 9000)).toBeCloseTo(10.016, 3);
  });
});
