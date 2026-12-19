import { expect, it } from 'vitest';
import { assessRoom, type Heard } from '../../src/practice/room.ts';

const notes = (n: number, o: Partial<Heard> = {}): Heard[] => Array.from({ length: n }, () => ({ validity: 'valid', guitar: 0.97, snrDb: 25, ...o }));
it('pièce calme et guitare bien captée : réglage équilibré, aucun conseil', () => {
  expect(assessRoom({ noiseDb: -65, falseQuiet: 0, played: notes(8), peak: 0.4 })).toMatchObject({ sensitivity: 'equilibre', recognised: 1, advice: [] });
});
it('la parole passe encore : écoute stricte', () => {
  expect(assessRoom({ noiseDb: -60, falseQuiet: 0, played: notes(8), peak: 0.4, speech: { seconds: 20, accepted: 3, rejected: 20 } }).sensitivity).toBe('strict');
});
it('guitare souvent mise en doute dans le calme : écoute souple', () => {
  expect(assessRoom({ noiseDb: -65, falseQuiet: 0, played: [...notes(4, { guitar: 0.7, validity: 'uncertain' }), ...notes(4)], peak: 0.4 }).sensitivity).toBe('souple');
});
it('signale un micro trop loin, saturé, ou une pièce bruyante', () => {
  expect(assessRoom({ noiseDb: -35, falseQuiet: 0, played: notes(8, { snrDb: 6 }), peak: 1 }).advice).toHaveLength(3);
  expect(assessRoom({ noiseDb: -65, falseQuiet: 0, played: notes(1), peak: 0.1 }).advice[0]).toMatch(/Trop peu/);
});
