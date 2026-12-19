import { describe, expect, it } from 'vitest';
import { newSkill, type Skill } from '../../src/practice/adaptive.ts';
import { reviewPlan } from '../../src/practice/review.ts';

const DAY = 86_400_000, now = 100 * DAY;
const map = (...s: Array<Partial<Skill> & { id: string }>): Map<string, Skill> => new Map(s.map((x) => [x.id, { ...newSkill(x.id), attempts: 5, ...x }]));
const known = { mastery: 0.95, interval: 4, lastSeen: now - 6 * DAY };

describe('révisions', () => {
  it('couvrent toutes les familles, avec une raison et un exercice ciblé', () => {
    for (const [id, kind] of [['int:7', 'ear'], ['dir:2', 'ear'], ['mem:3', 'echo'], ['chord:Em', 'chord'], ['piece:ode:wait', 'tab']] as const) {
      const [r] = reviewPlan(map({ id, ...known }), now);
      expect(r?.activity.kind, id).toBe(kind);
      expect(r!.skills).toEqual([id]);
      expect(r!.reason.length, id).toBeGreaterThan(15);
    }
    const [int] = reviewPlan(map({ id: 'int:7', ...known }), now);
    expect(int!.activity).toMatchObject({ mode: 'interval' });
    expect((int!.activity as { intervals: number[] }).intervals).toContain(7);
    expect((int!.activity as { intervals: number[] }).intervals.length).toBeGreaterThanOrEqual(3);
  });
  it('une difficulté repérée devient un exercice qui la vise', () => {
    const weak = [[1, 3], [2, 1], [3, 2]].map(([s, f]) => ({ id: `pos:${s}:${f}`, mastery: 0.2, lastSeen: now }));
    const [r] = reviewPlan(map(...weak, { id: 'pos:6:0', mastery: 0.95, lastSeen: now }), now);
    expect(r!.activity).toMatchObject({ kind: 'hunt', pool: expect.arrayContaining([{ string: 1, fret: 3 }, { string: 2, fret: 1 }, { string: 3, fret: 2 }]) });
    expect(r!.skills).not.toContain('pos:6:0');
    expect(r!.reason).toMatch(/fragile/);
  });
  it('rien à proposer quand tout est frais et solide', () => {
    expect(reviewPlan(map({ id: 'int:7', mastery: 0.95, interval: 4, lastSeen: now - DAY }), now)).toEqual([]);
    expect(reviewPlan(new Map(), now)).toEqual([]);
  });
});
