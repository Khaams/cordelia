import { estimateRoundTrip, type LatencyEstimate } from '../practice/evaluators.ts';
import { hit } from './drums.ts';
import { engine } from './engine.ts';

/**
 * Mesure réelle de l'aller-retour haut-parleur -> air -> micro : dix clics sont émis à des instants
 * connus, puis retrouvés dans le signal capté. Exige le haut-parleur intégré et une pièce calme.
 */
export async function measureRoundTrip(onProgress: (done: number, total: number) => void): Promise<LatencyEstimate> {
  if (!(await engine.startMic())) throw new Error('Le micro est indisponible.');
  const onsets: number[] = [];
  const off = engine.onOnset((e) => onsets.push(e.time));
  const first = engine.now + 0.8, gap = 0.55, total = 10;
  // Espacement irrégulier : un bruit périodique ne peut pas imiter la série.
  const clicks = Array.from({ length: total }, (_, i) => first + i * gap + (i % 3) * 0.037);
  clicks.forEach((t) => hit('accent', t, 2));
  try {
    for (let i = 0; i < total; i++) {
      await new Promise((r) => setTimeout(r, Math.max(0, (clicks[i]! - engine.now) * 1000)));
      onProgress(i + 1, total);
    }
    await new Promise((r) => setTimeout(r, 700));
  } finally {
    off();
  }
  return estimateRoundTrip(clicks, onsets.sort((a, b) => a - b));
}
