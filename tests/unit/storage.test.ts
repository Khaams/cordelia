import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseBackup, serialize } from '../../src/data/backup.ts';
import { loadAll } from '../../src/data/db.ts';
import { allAttempts, attemptsIn, attemptsOf, prune } from '../../src/data/journal.ts';
import { addRiff, deleteRiff, eraseEverything, forgetPaused, getData, loadData, openSession, pauseExercise, recordAttempt, recordSession, restore, saveSettings, snapshot } from '../../src/data/store.ts';
import { toCsv, type Attempt } from '../../src/practice/attempts.ts';

const attempt = (o: Partial<Attempt> = {}): Attempt => ({ activity: 'hunt', exercise: 'w1-cordes', skills: ['pos:1:0'], evaluated: ['pos:1:0'], assistance: 'aucune', result: 'reussi', responseMs: 900, target: 64, heard: 64, acoustic: { validity: 'valid', guitar: 0.98, ignored: 0 }, ...o });
/** Laisse finir les écritures lancées sans attente. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

describe('stockage local', () => {
  beforeAll(loadData);
  it('enregistre séances, leçons, compétences, réglages et riffs', async () => {
    const session = openSession();
    recordAttempt(attempt());
    await recordSession({ kind: 'tab', lessonId: 'w1-pouls', accuracy: 0.95, notes: 14, startedAt: Date.now() - 60_000, session });
    await saveSettings({ dailyGoal: 15, tempo: { ode: 0.9 } });
    await addRiff({ ts: 1, name: 'Essai', bpm: 90, notes: [{ t: 0, midi: 40 }] });
    await settle();
    const disk = await loadAll();
    expect(disk.skills).toHaveLength(1);
    expect(disk.lessons[0]).toMatchObject({ id: 'w1-pouls', stars: 3 });
    expect(disk.sessions[0]!.durationMs).toBeGreaterThan(59_000);
    expect(disk.settings.dailyGoal).toBe(15);
    expect(disk.riffs[0]!.name).toBe('Essai');
  });
  it('journal : contexte, répétition, et seules les compétences évaluées bougent', async () => {
    const session = openSession(), before = getData().skills.get('pos:1:0')!;
    const first = recordAttempt(attempt({ skills: ['pos:2:1', 'mem:3'], evaluated: ['mem:3'], activity: 'echo' }));
    const second = recordAttempt(attempt({ skills: ['pos:2:1', 'mem:3'], evaluated: ['mem:3'], activity: 'echo' }));
    recordAttempt(attempt({ result: 'non-evaluable', evaluated: [], acoustic: { validity: 'contaminated', ignored: 4 } }));
    recordAttempt(attempt({ result: 'non-evaluable' })); // même déclarée évaluée, une tentative douteuse ne compte pas
    await settle();
    expect([first.repetition, second.repetition, first.context]).toEqual([1, 2, 'rappel']);
    expect(getData().skills.has('pos:2:1')).toBe(false);
    expect(getData().skills.get('pos:1:0')).toEqual(before);
    expect(await attemptsIn(session)).toHaveLength(4);
    expect(await attemptsOf('mem:3')).toHaveLength(2);
  });
  it('séance interrompue : gardée, reprise, et comptée une seule fois', async () => {
    const session = openSession(), startedAt = Date.now() - 30_000, n = getData().sessions.length;
    await recordSession({ kind: 'hunt', lessonId: 'w1-cordes', accuracy: 1, notes: 4, startedAt, session, completed: false });
    await pauseExercise({ key: 'w1-cordes:x', ts: Date.now(), session, startedAt, elapsedMs: 30_000, request: { title: 'x', activity: { kind: 'hunt' } }, done: 4, total: 12, state: { done: 4, total: 12, correct: 4, unclear: 0 } });
    expect((await loadAll()).paused[0]).toMatchObject({ done: 4, total: 12, session });
    expect(getData().lessons.has('w1-cordes')).toBe(false);
    openSession(session);
    await recordSession({ kind: 'hunt', lessonId: 'w1-cordes', accuracy: 0.9, notes: 12, startedAt, session });
    await forgetPaused('w1-cordes:x');
    const disk = await loadAll();
    expect(disk.sessions).toHaveLength(n + 1);
    expect(disk.sessions.at(-1)).toMatchObject({ completed: true, notes: 12 });
    expect(disk.paused).toEqual([]);
  });
  it('export puis import rendent exactement les mêmes données, journal compris', async () => {
    const before = await snapshot(), text = serialize(before, Date.now());
    await deleteRiff(getData().riffs[0]!.id!);
    recordAttempt(attempt());
    await saveSettings({ dailyGoal: 99 });
    await settle();
    await restore(parseBackup(text));
    const after = await loadAll();
    expect(after.riffs).toEqual(before.riffs);
    expect(after.sessions).toEqual(before.sessions);
    const byId = (a: { id: string }, b: { id: string }): number => a.id.localeCompare(b.id);
    expect([...after.skills].sort(byId)).toEqual([...before.skills].sort(byId));
    expect(after.settings.dailyGoal).toBe(15);
    expect(await allAttempts()).toEqual(before.attempts);
    expect((await snapshot()).lessons).toEqual(before.lessons);
  });
  it('ne reprend pas la latence mesurée sur un autre appareil', async () => {
    const s = await snapshot();
    await restore(parseBackup(serialize({ ...s, settings: { ...s.settings, roundTrip: 0.3 } }, 0)));
    expect(getData().settings.roundTrip).toBeNull();
  });
  it('refuse un fichier étranger, abîmé ou trop récent sans toucher aux données', async () => {
    const before = await snapshot();
    expect(() => parseBackup('{oups')).toThrow(/lisible/);
    expect(() => parseBackup('{"format":"autre"}')).toThrow(/pas une sauvegarde/);
    expect(() => parseBackup(JSON.stringify({ format: 'cordelia-backup', version: 99 }))).toThrow(/plus récente/);
    expect(() => parseBackup(serialize({ ...before, skills: [{ ...before.skills[0]!, mastery: 7 }] }, 0))).toThrow(/abîmée/);
    expect(() => parseBackup(serialize({ ...before, attempts: [{ ...before.attempts[0]!, result: 'gagné' as never }] }, 0))).toThrow(/abîmée/);
    expect(await snapshot()).toEqual(before);
  });
  it('lit encore une sauvegarde de la première version', () => {
    const s = parseBackup(JSON.stringify({
      format: 'cordelia-backup', version: 1, exportedAt: '2026-01-01',
      settings: { notation: 'en', a4: 441, dailyGoal: 20, clickVolume: 0.5, wakeLock: true, onboarded: true, lastBackup: 0, roundTrip: null, tempo: {} },
      skills: [{ id: 'pos:1:0', mastery: 0.8, attempts: 12, correct: 10, ms: 1500, interval: 2, lastSeen: 1000 }],
      lessons: [{ id: 'w1-pouls', stars: 2, best: 0.8, plays: 3, completedAt: 5 }],
      sessions: [{ id: 1, ts: 5, kind: 'tab', lessonId: 'w1-pouls', accuracy: 0.8, stars: 2, durationMs: 1000, notes: 14 }], riffs: [],
    }));
    expect(s.settings).toMatchObject({ notation: 'en', a4: 441, sensitivity: 'equilibre' });
    expect(s.skills[0]).toMatchObject({ mastery: 0.8, attempts: 0, v1: { mastery: 0.8, attempts: 12, correct: 10 } });
    expect(s.sessions[0]).toMatchObject({ completed: true, stars: 2 });
    expect(s.attempts).toEqual([]);
  });
  it('CSV : une ligne par tentative, sans formule exécutable', async () => {
    const csv = toCsv([{ ...(await allAttempts())[0]!, exercise: '=1+1;"x"' }]);
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(csv).toContain(`"'=1+1;""x"""`);
  });
  it('durée de conservation, puis effacement complet', async () => {
    const total = (await allAttempts()).length;
    expect(await prune(Date.now())).toBe(0);
    expect(await prune(Date.now(), 400, total - 2)).toBe(2);
    expect(await prune(Date.now() + 401 * 86_400_000)).toBe(total - 2);
    await eraseEverything();
    const s = await snapshot();
    expect([s.skills, s.lessons, s.sessions, s.riffs, s.attempts, s.paused]).toEqual([[], [], [], [], [], []]);
  });
});
