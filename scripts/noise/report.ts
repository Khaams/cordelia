import type { Row } from './bench.ts';

const sum = (rs: readonly Row[], f: (r: Row) => number): number => rs.reduce((a, r) => a + f(r), 0);
const pct = (a: number, b: number): string => (b ? (100 * a / b).toFixed(1) : '–').padStart(6);
const at = (v: number[], p: number): number => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? NaN; };

export interface Metrics { precision: number; recall: number; f1: number; insertionsPerMin: number; substitutionRate: number; abstention: number; hitRate: number; wrongPerNote: number; p50: number; p95: number }
export function metrics(rs: readonly Row[]): Metrics {
  const right = sum(rs, (r) => r.right), accepted = sum(rs, (r) => r.accepted), notes = sum(rs, (r) => r.notes), found = sum(rs, (r) => r.found), asked = sum(rs, (r) => r.asked), min = sum(rs, (r) => r.minutes);
  const precision = accepted ? right / accepted : 1, recall = notes ? found / notes : 0, lat = rs.flatMap((r) => r.latency);
  return {
    precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    insertionsPerMin: sum(rs, (r) => r.insertions) / min, substitutionRate: accepted ? sum(rs, (r) => r.substitutions) / accepted : 0,
    abstention: notes ? sum(rs, (r) => r.withheld) / notes : 0,
    hitRate: asked ? sum(rs, (r) => r.hits) / asked : 0, wrongPerNote: asked ? sum(rs, (r) => r.wrongs) / asked : 0, p50: at(lat, 0.5), p95: at(lat, 0.95),
  };
}

export function report(rows: readonly Row[], title: string): string {
  const out = [title, ''];
  for (const kind of ['exercice', 'vif', 'jeu'] as const) {
    out.push(`${{ exercice: 'EXERCICE (notes isolées)', vif: 'VIF (notes détachées)   ', jeu: 'JEU (solos continus)' }[kind]}   précision  rappel     F1  abstent.  insert/min  subst%${kind === 'exercice' ? '  réussites  reproches/note' : ''}  latence p50/p95`);
    const line = (label: string, rs: Row[]): void => {
      if (!rs.length) return;
      const m = metrics(rs);
      out.push(`  ${label.padEnd(22)} ${pct(m.precision, 1)}  ${pct(m.recall, 1)} ${pct(m.f1, 1)}  ${pct(m.abstention, 1)}  ${m.insertionsPerMin.toFixed(1).padStart(8)}  ${pct(m.substitutionRate, 1)}${kind === 'exercice' ? `  ${pct(m.hitRate, 1)}      ${m.wrongPerNote.toFixed(2)}     ` : ''}   ${m.p50}/${m.p95}`);
    };
    line('sans parasite', rows.filter((r) => r.kind === kind && r.parasite === 'aucun'));
    for (const p of ['voix', 'conversation', 'bruit', 'musique']) for (const s of [20, 10, 5, 0]) line(`${p} SNR ${s}`, rows.filter((r) => r.kind === kind && r.parasite === p && r.snr === s));
  }
  out.push('SANS GUITARE              notes/min  crédits/min  reproches/min');
  for (const p of ['voix', 'conversation', 'bruit', 'musique']) for (const s of [0, 10, 20]) {
    const rs = rows.filter((r) => r.kind === 'seul' && r.parasite === p && r.snr === s), min = sum(rs, (r) => r.minutes);
    out.push(`  ${`${p} −${s} dB`.padEnd(22)} ${(sum(rs, (r) => r.accepted) / min).toFixed(1).padStart(8)}  ${(sum(rs, (r) => r.hits) / min).toFixed(2).padStart(9)}  ${(sum(rs, (r) => r.wrongs) / min).toFixed(1).padStart(10)}`);
  }
  out.push(`Calcul : ${(1000 * sum(rows, (r) => r.cpuMs) / sum(rows, (r) => r.frames)).toFixed(0)} µs par trame de 11,6 ms`);
  return out.join('\n');
}

/** Une ligne par variante : ce qui compte pour l'élève, guitare seule, guitare + parasites, parasites seuls. */
export function compare(all: Record<string, Row[]>): string {
  const out = ['                 VIF     GUITARE SEULE (exercice)        + VOIX PROCHE SNR 10          + CONVERSATION SNR 10        VOIX SEULE         CONVERS. SEULE    MUSIQUE SEULE',
    '                 réuss.  réuss. reproch. abst.  p50/p95  réuss. reproch. abst. F1      réuss. reproch. abst. F1     notes/mn crédits   notes/mn crédits  notes/mn crédits'];
  for (const [name, rows] of Object.entries(all)) {
    const ex = (p: string, snr: number): Metrics => metrics(rows.filter((r) => r.kind === 'exercice' && r.parasite === p && (p === 'aucun' || r.snr === snr)));
    const only = (p: string): string => { const rs = rows.filter((r) => r.kind === 'seul' && r.parasite === p), m = sum(rs, (r) => r.minutes); return `${(sum(rs, (r) => r.accepted) / m).toFixed(1).padStart(6)} ${(sum(rs, (r) => r.hits) / m).toFixed(2).padStart(7)} `; };
    const c = ex('aucun', 0), brisk = metrics(rows.filter((r) => r.kind === 'vif' && r.parasite === 'aucun')), v = ex('voix', 10), k = ex('conversation', 10), f = (m: Metrics): string => `${pct(m.hitRate, 1)}  ${m.wrongPerNote.toFixed(2)}  ${pct(m.abstention, 1)}`;
    out.push(`${name.padEnd(15)} ${pct(brisk.hitRate, 1)}  ${f(c)}  ${`${c.p50}/${c.p95}`.padStart(8)}   ${f(v)} ${pct(v.f1, 1)}   ${f(k)} ${pct(k.f1, 1)}    ${only('voix')}   ${only('conversation')}   ${only('musique')}`);
  }
  return out.join('\n');
}
