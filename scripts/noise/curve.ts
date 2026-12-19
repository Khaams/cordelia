/**
 * Courbe couverture / risque et calibration, à partir des résultats déjà écrits par bench.ts.
 * Usage : node scripts/noise/curve.ts dev|test [variante]
 */
import { readFileSync } from 'node:fs';
import type { Row } from './bench.ts';

const [split = 'dev', wanted = 'A-regles,B-mesures,C-hybride'] = process.argv.slice(2);
const pct = (a: number, b: number): string => (b ? (100 * a / b).toFixed(1) : '–').padStart(6);
for (const name of wanted.split(',')) {
  const rows = JSON.parse(readFileSync(`.data/noise/results/${split}-${name}.json`, 'utf8')) as Array<Row & { scored: Array<[number, number]> }>;
  const pick = (f: (r: Row) => boolean): Array<[number, number]> => rows.filter(f).flatMap((r) => r.scored);
  const clean = pick((r) => r.parasite === 'aucun').filter(([, k]) => k > 0), mixed = pick((r) => r.kind !== 'seul' && r.parasite !== 'aucun');
  const voice = rows.filter((r) => r.kind === 'seul' && r.parasite === 'voix'), minutes = voice.reduce((a, r) => a + r.minutes, 0), alone = voice.flatMap((r) => r.scored);
  const good = mixed.filter(([, k]) => k === 1).length;
  console.log(`\n${split}, ${name}\n  seuil   couverture   couverture    risque        voix seule\n          guit. seule  avec bruit    avec bruit    notes/min`);
  for (const t of [0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98]) {
    const kept = mixed.filter(([g]) => g >= t);
    console.log(`  ${t.toFixed(2)}    ${pct(clean.filter(([g]) => g >= t).length, clean.length)} %     ${pct(kept.filter(([, k]) => k === 1).length, good)} %      ${pct(kept.filter(([, k]) => k !== 1).length, kept.length)} %     ${(alone.filter(([g]) => g >= t).length / minutes).toFixed(1).padStart(6)}`);
  }
  // Une confiance est calibrée si, parmi les notes notées 0,8, environ 80 % viennent vraiment de la guitare.
  const bins = [0, 0.2, 0.4, 0.6, 0.8, 0.95, 1.0001], every = [...mixed, ...alone];
  console.log(`  calibration : ${bins.slice(1).map((hi, i) => { const b = every.filter(([g]) => g >= bins[i]! && g < hi); return `${(b.reduce((a, [g]) => a + g, 0) / (b.length || 1)).toFixed(2)}→${(b.filter(([, k]) => k > 0).length / (b.length || 1)).toFixed(2)} (${b.length})`; }).join('  ')}`);
}
