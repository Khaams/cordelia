import type { Activity } from '../data/curriculum.ts';
import type { Position, StringNumber } from '../music/theory.ts';
import { isDue, need, type Skill } from './adaptive.ts';

export interface Review { id: string; title: string; /** Compétences visées. */ skills: string[]; /** Pourquoi cette révision est proposée, en une phrase. */ reason: string; activity: Activity }

const DEFAULT_ECHO: Position[] = ([1, 2, 3] as const).flatMap((string) => (string === 3 ? [0, 2] : [0, 1, 3]).map((fret) => ({ string, fret })));
const ALL_INTERVALS = [1, 2, 3, 4, 5, 7, 9, 12];
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * Révisions utiles maintenant, pour toutes les familles de compétences : délai de rappel écoulé, ou réussite encore fragile.
 * Les plus pressantes d'abord. Chacune dit pourquoi elle est proposée.
 */
export function reviewPlan(skills: ReadonlyMap<string, Skill>, now: number, limit = 3): Review[] {
  const pick = (prefix: string, max: number): { ids: string[]; due: number; score: number } => {
    const list = [...skills.values()].filter((s) => s.id.startsWith(`${prefix}:`) && (isDue(s, now) || (s.attempts + s.helped >= 2 && s.mastery < 0.75)))
      .sort((a, b) => Number(isDue(b, now)) - Number(isDue(a, now)) || need(b, now) - need(a, now)).slice(0, max);
    return { ids: list.map((s) => s.id), due: list.filter((s) => isDue(s, now)).length, score: list.reduce((a, s) => a + need(s, now) + (isDue(s, now) ? 0.5 : 0), 0) / Math.sqrt(list.length || 1) };
  };
  const why = (due: number, total: number, one: string, many: string): string => [
    due ? `${plural(due, one, many)} à retrouver après un délai, pour vérifier que ça tient` : '',
    total - due ? `${plural(total - due, one, many)} encore fragile${total - due > 1 ? 's' : ''}` : '',
  ].filter(Boolean).join(', ');
  const out: Array<Review & { score: number }> = [];
  const last = (id: string): number => Number(id.split(':')[1]);

  const pos = pick('pos', 8);
  if (pos.ids.length >= 3) {
    const pool = pos.ids.map((id): Position => { const [, string, fret] = id.split(':'); return { string: Number(string) as StringNumber, fret: Number(fret) }; });
    out.push({ id: 'pos', title: 'Cases du manche', skills: pos.ids, reason: why(pos.due, pos.ids.length, 'case', 'cases'), activity: { kind: 'hunt', pool, count: 12 }, score: pos.score });
  }
  const int = pick('int', 4);
  if (int.ids.length) {
    // Un intervalle se reconnaît par contraste : on l'entoure des plus proches.
    const aim = int.ids.map(last), around = ALL_INTERVALS.filter((i) => !aim.includes(i)).sort((a, b) => Math.min(...aim.map((x) => Math.abs(x - a))) - Math.min(...aim.map((x) => Math.abs(x - b))));
    out.push({ id: 'int', title: 'Intervalles', skills: int.ids, reason: why(int.due, int.ids.length, 'intervalle', 'intervalles'), activity: { kind: 'ear', mode: 'interval', intervals: [...aim, ...around].slice(0, Math.max(3, aim.length + 1)), count: 10 }, score: int.score });
  }
  const dir = pick('dir', 4);
  if (dir.ids.length) out.push({ id: 'dir', title: 'Plus haut ou plus bas', skills: dir.ids, reason: why(dir.due, dir.ids.length, 'écart', 'écarts'), activity: { kind: 'ear', mode: 'direction', intervals: dir.ids.map(last), count: 8 }, score: dir.score });
  const mem = pick('mem', 1);
  if (mem.ids.length) out.push({ id: 'mem', title: 'Écho', skills: mem.ids, reason: `${mem.due ? 'Mémoire à vérifier après un délai' : 'Mémoire encore fragile'} pour les phrases de ${last(mem.ids[0]!)} notes`, activity: { kind: 'echo', pool: DEFAULT_ECHO, length: last(mem.ids[0]!), count: 6 }, score: mem.score });
  const chord = pick('chord', 4);
  if (chord.ids.length) out.push({ id: 'chord', title: 'Accords', skills: chord.ids, reason: why(chord.due, chord.ids.length, 'accord', 'accords'), activity: { kind: 'chord', chords: chord.ids.map((id) => id.split(':')[1]!), rounds: chord.ids.length < 3 ? 2 : 1 }, score: chord.score });
  const piece = pick('piece', 1);
  if (piece.ids.length) {
    const [, score, mode] = piece.ids[0]!.split(':');
    out.push({ id: 'piece', title: 'Rejouer un morceau', skills: piece.ids, reason: piece.due ? 'Réussi il y a quelque temps : le retrouver sans préparation l’ancre' : 'Encore fragile de bout en bout', activity: { kind: 'tab', score: score!, mode: mode === 'tempo' ? 'tempo' : 'wait' }, score: piece.score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _, ...r }) => r);
}
