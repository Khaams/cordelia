/** Coût de la validation : temps de calcul par trame et mémoire, sur de la parole (le pire cas, beaucoup de notes à examiner). */
import { AnalysisPipeline } from '../../src/audio/dsp/pipeline.ts';
import { GuitarValidator } from '../../src/audio/dsp/validator.ts';
import { renderVoice } from '../../tests/voice.ts';

const sampleRate = 48000, x = renderVoice({ seconds: 60, sampleRate, f0: 130, seed: 7 });
for (const validated of [false, true, false, true]) {
  globalThis.gc?.();
  const before = process.memoryUsage().heapUsed + process.memoryUsage().arrayBuffers;
  const p = new AnalysisPipeline({ sampleRate, validator: validated ? new GuitarValidator(sampleRate) : undefined, onEvent: () => undefined }), ms: number[] = [];
  for (let i = 0; i + 512 <= x.length; i += 512) { const t = performance.now(); p.push(x.subarray(i, i + 512), i / sampleRate); ms.push(performance.now() - t); }
  globalThis.gc?.();
  const kept = process.memoryUsage().heapUsed + process.memoryUsage().arrayBuffers - before;
  ms.sort((a, b) => a - b);
  const at = (q: number): string => (ms[Math.floor(ms.length * q)]! * 1000).toFixed(0);
  console.log(`${validated ? 'avec' : 'sans'} validation : moyenne ${(1000 * ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0)} µs, médiane ${at(0.5)}, P95 ${at(0.95)}, P99 ${at(0.99)}, max ${at(0.99999)} µs par bloc de 10,7 ms ; mémoire retenue ${(kept / 1024).toFixed(0)} Ko`);
}
