import type { Truth } from './scenes.ts';

export interface Heard { at: number; pitch: number }
export type Outcome = 'juste' | 'substitution' | 'insertion';
export interface Matching { /** Verdict de chaque événement entendu. */ heard: Outcome[]; /** Indice de l'événement apparié à chaque note réelle, -1 sinon. */ truth: number[] }

/** Couplage maximal (Kuhn) : chaque note réelle et chaque événement ne servent qu'une fois. */
function couple(a: number, edges: ReadonlyArray<readonly number[]>): Map<number, number> {
  const owner = new Map<number, number>();
  const visit = (i: number, seen: Set<number>): boolean => {
    for (const j of edges[i]!) {
      if (seen.has(j)) continue;
      seen.add(j);
      const o = owner.get(j);
      if (o === undefined || visit(o, seen)) { owner.set(j, i); return true; }
    }
    return false;
  };
  for (let i = 0; i < a; i++) visit(i, new Set());
  return owner;
}

/**
 * Appariement un à un. D'abord hauteur et instant justes ; puis, parmi les restes, instant juste et hauteur
 * fausse (substitution). Ce qui reste est une insertion ou une omission.
 */
export function match(truth: readonly Truth[], heard: readonly Heard[], slack = 0.12, cents = 0.6): Matching {
  const near = (t: Truth, h: Heard): boolean => Math.abs(h.at - t.s) <= slack;
  const order = (i: number, js: number[]): number[] => js.sort((x, y) => Math.abs(heard[x]!.at - truth[i]!.s) - Math.abs(heard[y]!.at - truth[i]!.s));
  const all = heard.map((_, j) => j);
  const good = couple(truth.length, truth.map((t, i) => order(i, all.filter((j) => near(t, heard[j]!) && Math.abs(heard[j]!.pitch - t.midi) <= cents))));
  const out: Matching = { heard: heard.map(() => 'insertion'), truth: truth.map(() => -1) };
  for (const [j, i] of good) { out.heard[j] = 'juste'; out.truth[i] = j; }
  const restT = truth.map((_, i) => i).filter((i) => out.truth[i] === -1), restH = all.filter((j) => out.heard[j] === 'insertion');
  const sub = couple(restT.length, restT.map((i) => order(i, restH.filter((j) => near(truth[i]!, heard[j]!)))));
  for (const [j] of sub) out.heard[j] = 'substitution';
  return out;
}
