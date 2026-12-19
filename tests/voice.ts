/**
 * Voix de synthèse : impulsions glottiques à hauteur glissante, filtrées par trois formants, en syllabes.
 * Autonome (aucune dépendance) pour être aussi injectée dans une page. Ce n'est pas une vraie voix :
 * l'efficacité sur de la parole réelle se mesure avec scripts/noise/bench.ts.
 */
export function renderVoice({ seconds, sampleRate, f0, seed }: { seconds: number; sampleRate: number; f0: number; seed: number }): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(seconds * sampleRate)), vowels = [[730, 1090, 2440], [270, 2290, 3010], [530, 1840, 2480], [570, 840, 2410]];
  let a = seed >>> 0;
  const random = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let at = 0.5; at < seconds - 0.4; at += 0.2 + 0.18 * random()) {
    const n = Math.round((0.13 + 0.12 * random()) * sampleRate), start = Math.round(at * sampleRate), formants = vowels[Math.floor(random() * 4)]!;
    const from = f0 * (0.85 + 0.35 * random()), to = from * (0.8 + 0.4 * random()), state = formants.map(() => [0, 0]);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      phase += (from + (to - from) * (i / n)) * (1 + 0.01 * (random() - 0.5)) / sampleRate;
      let source = (random() - 0.5) * 0.04, y = 0;
      if (phase >= 1) { phase -= 1; source += 1; }
      for (let k = 0; k < 3; k++) {
        const r = Math.exp(-Math.PI * (80 + 40 * k) / sampleRate), s = state[k]!;
        const v = source * (1 - r) + 2 * r * Math.cos(2 * Math.PI * formants[k]! / sampleRate) * s[0]! - r * r * s[1]!;
        s[1] = s[0]!;
        s[0] = v;
        y += v / (k + 1);
      }
      out[start + i]! += 3 * y * Math.sin(Math.PI * i / n) ** 0.5;
    }
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < out.length; i++) out[i] = 0.3 * out[i]! / peak;
  return out;
}
