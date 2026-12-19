import { describe, expect, it } from 'vitest';
import type { NoteEvent, Validity } from '../../src/audio/dsp/types.ts';
import { LESSONS } from '../../src/data/curriculum.ts';
import { SCORES, scoreById } from '../../src/data/scores.ts';
import { barCount, parseScore, sliceBars } from '../../src/music/tab.ts';
import { CHORDS, chordPositions, easiestPosition, midiAt, noteName, parseNote } from '../../src/music/theory.ts';
import { need, newSkill, nextTempo, pickNext, stageOf, updateSkill, weakestBar, type Skill } from '../../src/practice/adaptive.ts';
import { estimateRoundTrip, GRACE, starsFor, TargetJudge, TimedMatcher } from '../../src/practice/evaluators.ts';
import { currentLesson, mergeLesson, minutesPerDay, streak, type SessionRecord } from '../../src/practice/progress.ts';

const note = (midi: number, onset: number, extra: Partial<NoteEvent> = {}): NoteEvent =>
  ({ type: 'note', midi, cents: 0, onsetTime: onset, confirmedTime: onset + 0.06, clarity: 1, db: -20, legato: false, ...extra });

const heard = (validity: Validity): Partial<NoteEvent> => ({ observation: { validity, guitarConfidence: 0.5, speechConfidence: 0.5, reasons: [] } as unknown as NonNullable<NoteEvent['observation']> });

describe('théorie et tablatures', () => {
  it('noms, positions et doigtés', () => {
    expect(parseNote('E2')).toBe(40);
    expect(parseNote('F#3')).toBe(54);
    expect(noteName(61, 'fr')).toBe('Do♯');
    expect(midiAt({ string: 2, fret: 1 })).toBe(60);
    expect(easiestPosition(60)).toEqual({ string: 2, fret: 1 });
    expect(easiestPosition(57)).toEqual({ string: 3, fret: 2 });
  });
  it('chaque accord contient exactement ses notes', () => {
    const triads: Record<string, number[]> = { Em: [4, 7, 11], Am: [9, 0, 4], C: [0, 4, 7], G: [7, 11, 2], D: [2, 6, 9], E: [4, 8, 11], A: [9, 1, 4], Dm: [2, 5, 9] };
    for (const c of CHORDS) expect([...new Set(chordPositions(c).map((p) => midiAt(p) % 12))].sort(), c.id).toEqual([...triads[c.id]!].sort());
  });
  it('refuse une mesure incomplète', () => {
    expect(() => parseScore({ id: 'x', title: '', credit: '', bpm: 60, tab: '1/0:1 1/0 | 1/0:4' })).toThrow(/mesure 1/);
  });
  it('toutes les pièces sont complètes, jouables et créditées', () => {
    for (const s of SCORES.values()) {
      expect(s.totalBeats % s.beatsPerBar, s.id).toBeCloseTo(0);
      expect(s.credit).toMatch(/Cordelia|domaine public/);
      for (const n of s.notes) expect(n.fret, s.id).toBeLessThanOrEqual(8);
      s.notes.slice(1).forEach((n, i) => expect(n.beat).toBeGreaterThanOrEqual(s.notes[i]!.beat + s.notes[i]!.duration - 1e-6));
    }
  });
  it('une boucle de mesures repart de zéro', () => {
    const s = sliceBars(scoreById('ode'), 2, 3);
    expect(barCount(s)).toBe(2);
    expect(s.notes[0]!.beat).toBe(0);
  });
  it('le parcours compte 40 leçons uniques dont les partitions existent', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(40);
    for (const l of LESSONS) if (l.activity.kind === 'tab') expect(SCORES.has(l.activity.score), l.id).toBe(true);
  });
});

describe('juge de note', () => {
  it('valide tout de suite une note juste', () => {
    const j = new TargetJudge();
    j.arm(60, 0);
    expect(j.note(note(60, 1))?.kind).toBe('hit');
  });
  it('ne pénalise pas une lecture corrigée, mais compte une vraie erreur après le délai', () => {
    const j = new TargetJudge();
    j.arm(60, 0);
    expect(j.note(note(72, 1))).toBeNull();
    expect(j.note(note(60, 1, { revises: true, legato: true }))?.kind).toBe('hit');
    j.arm(60, 2);
    expect(j.note(note(62, 3))).toBeNull();
    expect(j.tick(3.06 + GRACE / 2)).toBeNull();
    expect(j.tick(3.06 + GRACE + 0.01)?.kind).toBe('wrong');
    expect(j.tick(9)).toBeNull();
  });
  it('ignore les sons antérieurs à la question', () => {
    const j = new TargetJudge();
    j.arm(60, 5);
    expect(j.note(note(60, 4.9))).toBeNull();
  });
  it('la corde précédente qui résonne encore n’est pas une erreur, la rejouer plus tard en est une', () => {
    const j = new TargetJudge();
    j.arm(45, 0);
    j.note(note(45, 1));
    j.arm(55, 1.1);
    expect(j.note(note(45, 1.5))?.kind).toBe('ignored');
    expect(j.note(note(45, 3))).toBeNull();
    expect(j.tick(3.5)?.kind).toBe('wrong');
  });
  it('un son douteux fait avancer l’exercice sans rien créditer', () => {
    for (const v of ['uncertain', 'contaminated'] as const) {
      const j = new TargetJudge();
      j.arm(60, 0);
      expect(j.note(note(60, 1, heard(v)))).toMatchObject({ kind: 'hit', credited: false });
    }
  });
  it('un son étranger n’est jamais une erreur, ni une réussite', () => {
    for (const v of ['uncertain', 'contaminated', 'non-instrumental'] as const) {
      const j = new TargetJudge();
      j.arm(60, 0);
      expect(j.note(note(64, 1, heard(v)))?.kind).toBe('ignored');
      expect(j.tick(9)).toBeNull();
    }
    const j = new TargetJudge();
    j.arm(60, 0);
    expect(j.note(note(60, 1, heard('non-instrumental')))?.kind).toBe('ignored');
  });
});

describe('jeu en rythme', () => {
  const targets = [0, 1, 2, 3].map((time) => ({ time, midi: 60 }));
  it('compense la latence et mesure l’écart', () => {
    const m = new TimedMatcher(targets, 0.12);
    expect(m.note(note(60, 1.15))).toMatchObject({ index: 1, delta: expect.closeTo(0.03), credited: true });
  });
  it('une note ne valide qu’une cible, les notes en trop sont comptées', () => {
    const m = new TimedMatcher(targets, 0);
    m.note(note(60, 0));
    expect(m.note(note(60, 0.05))).toBeNull();
    expect(m.note(note(61, 1))).toBeNull();
    // La note fausse jouée à la place de la 2e cible est une substitution, pas une note en trop.
    expect(m.insertions).toBe(1);
    expect(m.expire(1.6).map((x) => [x.index, x.why, x.heard])).toEqual([[1, 'substitution', 61]]);
  });
  it('déclare manquée une cible seulement après le délai de confirmation', () => {
    const m = new TimedMatcher(targets, 0.1);
    expect(m.expire(0.3)).toEqual([]);
    expect(m.expire(0.6)).toEqual([{ index: 0, why: 'omission' }]);
    expect(m.accuracy).toBe(0);
  });
  it('des croches rapides ne se volent pas leurs validations', () => {
    const fast = [0, 0.2, 0.4, 0.6].map((time) => ({ time, midi: 60 }));
    const m = new TimedMatcher(fast, 0);
    fast.forEach((t) => m.note(note(60, t.time + 0.04)));
    expect(m.hits.map((h) => h?.index)).toEqual([0, 1, 2, 3]);
  });
  it('une note couverte par une voix n’est ni juste ni oubliée', () => {
    const m = new TimedMatcher(targets, 0);
    m.note(note(60, 0));
    m.note(note(67, 1, heard('contaminated'))); // son douteux dans la fenêtre de la 2e cible
    expect(m.expire(1.6)[0]).toMatchObject({ index: 1, why: 'non-evaluable' });
    expect(m.expire(2.6, true)[0]).toMatchObject({ index: 2, why: 'non-evaluable' }); // voix en cours
    expect(m.expire(3.6)[0]).toMatchObject({ index: 3, why: 'omission' });
    expect(m.accuracy).toBe(0.5);
  });
});

describe('calibrage', () => {
  const clicks = [1, 2, 3, 4, 5, 6, 7, 8];
  it('retrouve l’aller-retour malgré un clic perdu et un bruit', () => {
    const r = estimateRoundTrip(clicks, clicks.filter((c) => c !== 4).map((c) => c + 0.083 + (c % 2) * 0.002).concat(5.5).sort());
    expect(r.roundTrip).toBeCloseTo(0.084, 2);
    expect(r.reliable).toBe(true);
  });
  it('refuse une mesure dispersée ou vide', () => {
    expect(estimateRoundTrip(clicks, clicks.map((c, i) => c + 0.05 + i * 0.03)).reliable).toBe(false);
    expect(estimateRoundTrip(clicks, []).reliable).toBe(false);
  });
});

describe('adaptation', () => {
  const solo = { result: 'reussi', assistance: 'aucune', activity: 'hunt', responseMs: 1500 } as const, DAY = 86_400_000;
  const skill = (o: Partial<Skill> & { id: string }): Skill => ({ ...newSkill(o.id), ...o });
  it('la maîtrise monte avec les réussites et baisse avec les erreurs', () => {
    let s = newSkill('a');
    for (let i = 0; i < 10; i++) s = updateSkill(s, solo, i * 1000);
    expect(s.mastery).toBeGreaterThan(0.9);
    const low = updateSkill(s, { ...solo, result: 'echoue' }, 20000);
    expect(low.mastery).toBeLessThan(s.mastery);
    expect(low.interval).toBe(0);
  });
  it('une compétence maîtrisée revient en révision après son intervalle', () => {
    const s = skill({ id: 'a', mastery: 0.95, attempts: 20, correct: 19, ms: 1200, interval: 2, lastSeen: 0 });
    expect(need(s, 86_400_000 * 5)).toBeGreaterThan(need(s, 86_400_000));
  });
  it('une réussite aidée ne valide pas l’autonomie', () => {
    let s = newSkill('a');
    for (let d = 0; d < 10; d++) s = updateSkill(s, { ...solo, assistance: d % 2 ? 'indice' : 'guide' }, d * DAY);
    expect(s).toMatchObject({ mastery: 0.3, attempts: 0, correct: 0, retained: 0, days: 0, helped: 10 });
    expect(s.guided).toBeGreaterThan(0.85);
    expect(['autonome', 'consolide']).not.toContain(stageOf(s));
  });
  it('une observation non évaluable ne change rien, pas même la date', () => {
    const s = updateSkill(newSkill('a'), solo, 5000);
    expect(updateSkill(s, { ...solo, result: 'non-evaluable' }, 9 * DAY)).toBe(s);
  });
  it('cinquante réussites de suite ne sont pas une rétention, trois jours espacés si', () => {
    let s = newSkill('a');
    for (let i = 0; i < 50; i++) s = updateSkill(s, solo, 1e12 + i * 20_000);
    expect(s).toMatchObject({ retained: 0, days: 1, interval: 1 });
    expect(stageOf(s)).toBe('autonome');
    for (const d of [1, 3]) s = updateSkill(s, solo, 1e12 + d * DAY);
    expect(s).toMatchObject({ retained: 2, days: 3 });
    expect(stageOf(s)).toBe('consolide');
  });
  it('tire bien plus souvent les points faibles, sans répétition immédiate', () => {
    const skills = new Map<string, Skill>([
      ['fort', skill({ id: 'fort', mastery: 0.95, attempts: 20, correct: 19, ms: 1000, interval: 8, lastSeen: 1000 })],
      ['faible', skill({ id: 'faible', mastery: 0.2, attempts: 20, correct: 4, ms: 4000, interval: 0, lastSeen: 1000 })],
      ['moyen', skill({ id: 'moyen', mastery: 0.6, attempts: 20, correct: 12, ms: 2000, interval: 1, lastSeen: 1000 })],
    ]);
    let seed = 1, last: string | null = null;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const count: Record<string, number> = { fort: 0, faible: 0, moyen: 0 };
    for (let i = 0; i < 3000; i++) {
      const next: string = pickNext([...skills.keys()], (x) => x, skills, last, 2000, random);
      expect(next).not.toBe(last);
      count[next]!++;
      last = next;
    }
    expect(count.faible!).toBeGreaterThan(count.moyen!);
    expect(count.moyen!).toBeGreaterThan(count.fort! * 1.5);
  });
  it('le tempo suit la réussite et reste borné', () => {
    expect(nextTempo(0.8, 1)).toBeGreaterThan(0.8);
    expect(nextTempo(0.8, 0.5)).toBeLessThan(0.8);
    expect(nextTempo(0.5, 0)).toBe(0.5);
    expect(nextTempo(1.2, 1)).toBe(1.2);
  });
  it('isole la mesure la plus fragile', () => {
    expect(weakestBar([{ bar: 0, ok: true }, { bar: 1, ok: false }, { bar: 1, ok: true }])).toEqual({ bar: 1, accuracy: 0.5 });
    expect(weakestBar([{ bar: 0, ok: true }])).toBeNull();
  });
});

describe('progression', () => {
  const at = (y: number, m: number, d: number): SessionRecord => ({ ts: new Date(y, m - 1, d, 18).getTime(), kind: 'tab', lessonId: null, accuracy: 1, stars: 3, durationMs: 600000, notes: 10, completed: true });
  it('série de jours, y compris au changement d’heure', () => {
    const s = [at(2026, 3, 27), at(2026, 3, 28), at(2026, 3, 29), at(2026, 3, 30)];
    expect(streak(s, new Date(2026, 2, 30, 20).getTime())).toBe(4);
    expect(streak(s, new Date(2026, 2, 31, 9).getTime())).toBe(4);
    expect(streak(s, new Date(2026, 3, 1, 9).getTime())).toBe(0);
  });
  it('minutes par jour', () => {
    const d = minutesPerDay([at(2026, 5, 4), at(2026, 5, 4)], new Date(2026, 4, 5).getTime(), 7);
    expect(d).toHaveLength(7);
    expect(d[5]!.minutes).toBe(20);
  });
  it('le meilleur résultat est conservé et la leçon suivante avance', () => {
    const a = mergeLesson(undefined, 'a', 2, 0.8, 5);
    const b = mergeLesson(a, 'a', 1, 0.6, 9);
    expect(b).toMatchObject({ stars: 2, best: 0.8, plays: 2, completedAt: 5 });
    expect(currentLesson(['a', 'b'], new Map([['a', b]]))).toBe('b');
  });
  it('étoiles', () => expect([0.3, 0.6, 0.8, 0.95].map(starsFor)).toEqual([0, 1, 2, 3]));
});
