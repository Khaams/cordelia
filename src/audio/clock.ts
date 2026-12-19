/**
 * Horloge lissée. `AudioContext.currentTime` avance par paliers (taille du tampon matériel, souvent
 * 5 à 20 ms dans WebKit) : lue telle quelle, une tablature tremble. On suit l'écart entre
 * l'horloge audio et `performance.now()` et on ne corrige que lentement, sauf vrai décrochage.
 */
export class SmoothClock {
  private offset: number | null = null;
  private last = -Infinity;

  reset(): void {
    this.offset = null;
    this.last = -Infinity;
  }

  /** @param audio temps audio brut (s) ; @param perf performance.now() (ms). @returns temps audio lissé (s). */
  read(audio: number, perf: number): number {
    const now = perf / 1000;
    const measured = audio - now;
    if (this.offset === null || Math.abs(measured - this.offset) > 0.12) {
      this.offset = measured;
      this.last = -Infinity;
    } else {
      // currentTime est toujours en retard d'une fraction de tampon : on suit plutôt l'enveloppe haute.
      this.offset += (measured - this.offset) * (measured > this.offset ? 0.1 : 0.01);
    }
    this.last = Math.max(this.last, now + this.offset); // jamais en arrière
    return this.last;
  }
}
