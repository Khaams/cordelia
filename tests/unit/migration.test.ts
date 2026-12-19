import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it } from 'vitest';
import { db } from '../../src/data/db.ts';
import { getData, loadData, recordAttempt } from '../../src/data/store.ts';

/** Base telle que la version publiée la crée (src/data/db.ts au commit a03e82d). */
async function firstVersion(): Promise<void> {
  const d = await openDB('cordelia', 1, {
    upgrade(x) {
      x.createObjectStore('settings');
      x.createObjectStore('skills', { keyPath: 'id' });
      x.createObjectStore('lessons', { keyPath: 'id' });
      x.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex('ts', 'ts');
      x.createObjectStore('riffs', { keyPath: 'id', autoIncrement: true });
    },
  });
  await d.put('settings', { notation: 'en', dailyGoal: 25, onboarded: true, roundTrip: 0.11, tempo: { ode: 0.8 } }, 'main');
  await d.put('skills', { id: 'pos:1:3', mastery: 0.9, attempts: 30, correct: 27, ms: 1400, interval: 4, lastSeen: 1000 });
  await d.put('skills', { id: 'int:7', mastery: 0.5, attempts: 6, correct: 3, ms: 3000, interval: 0, lastSeen: 2000 });
  await d.put('lessons', { id: 'w1-pouls', stars: 3, best: 1, plays: 2, completedAt: 5 });
  await d.put('sessions', { ts: 10, kind: 'tab', lessonId: 'w1-pouls', accuracy: 1, stars: 3, durationMs: 60_000, notes: 14 });
  await d.put('riffs', { ts: 3, name: 'Mon riff', bpm: 90, notes: [{ t: 0, midi: 40 }] });
  d.close();
}

it('une base de la première version garde tout après migration', async () => {
  await firstVersion();
  await loadData();
  const s = getData();
  expect(s.settings).toMatchObject({ notation: 'en', dailyGoal: 25, onboarded: true, roundTrip: 0.11, tempo: { ode: 0.8 }, sensitivity: 'equilibre' });
  expect(s.lessons.get('w1-pouls')).toMatchObject({ stars: 3, best: 1, plays: 2 });
  expect(s.sessions[0]).toMatchObject({ ts: 10, notes: 14, completed: true });
  expect(s.riffs[0]!.name).toBe('Mon riff');
  // Le niveau est conservé, mais l'autonomie doit être confirmée : la V1 comptait aussi les réussites aidées.
  expect(s.skills.get('pos:1:3')).toMatchObject({ mastery: 0.9, interval: 4, attempts: 0, v1: { mastery: 0.9, attempts: 30, correct: 27 } });
  const archive = await (await db()).get('archive', 'v1') as { skills: unknown[]; riffs: unknown[] };
  expect(archive.skills).toContainEqual({ id: 'pos:1:3', mastery: 0.9, attempts: 30, correct: 27, ms: 1400, interval: 4, lastSeen: 1000 });
  expect(archive.riffs).toHaveLength(1);
  recordAttempt({ activity: 'hunt', skills: ['pos:1:3'], evaluated: ['pos:1:3'], assistance: 'aucune', result: 'reussi', responseMs: 1200 });
  expect(getData().skills.get('pos:1:3')).toMatchObject({ attempts: 1, correct: 1 });
});
