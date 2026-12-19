import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseBackup, serialize } from '../../src/data/backup.ts';
import { loadAll } from '../../src/data/db.ts';
import { addRiff, deleteRiff, getData, loadData, recordAttempt, recordSession, restore, saveSettings, snapshot } from '../../src/data/store.ts';

describe('stockage local', () => {
  beforeAll(loadData);
  it('enregistre séances, leçons, compétences, réglages et riffs', async () => {
    recordAttempt({ skill: 'pos:1:0', ok: true, ms: 900 });
    await recordSession({ kind: 'tab', lessonId: 'w1-pouls', accuracy: 0.95, notes: 14, startedAt: Date.now() - 60_000 });
    await saveSettings({ dailyGoal: 15, tempo: { ode: 0.9 } });
    await addRiff({ ts: 1, name: 'Essai', bpm: 90, notes: [{ t: 0, midi: 40 }] });
    const disk = await loadAll();
    expect(disk.skills).toHaveLength(1);
    expect(disk.lessons[0]).toMatchObject({ id: 'w1-pouls', stars: 3 });
    expect(disk.sessions[0]!.durationMs).toBeGreaterThan(59_000);
    expect(disk.settings.dailyGoal).toBe(15);
    expect(disk.riffs[0]!.name).toBe('Essai');
  });
  it('export puis import rendent exactement les mêmes données', async () => {
    const before = (await loadAll());
    const text = serialize(before, Date.now());
    await deleteRiff(getData().riffs[0]!.id!);
    await saveSettings({ dailyGoal: 99 });
    await restore(parseBackup(text));
    const after = await loadAll();
    expect(after.riffs).toEqual(before.riffs);
    expect(after.sessions).toEqual(before.sessions);
    expect(after.settings.dailyGoal).toBe(15);
    expect(snapshot().lessons).toEqual(before.lessons);
  });
  it('ne reprend pas la latence mesurée sur un autre appareil', async () => {
    const s = snapshot();
    await restore(parseBackup(serialize({ ...s, settings: { ...s.settings, roundTrip: 0.3 } }, 0)));
    expect(getData().settings.roundTrip).toBeNull();
  });
  it('refuse un fichier étranger, abîmé ou trop récent sans toucher aux données', async () => {
    const before = await loadAll();
    expect(() => parseBackup('{oups')).toThrow(/lisible/);
    expect(() => parseBackup('{"format":"autre"}')).toThrow(/pas une sauvegarde/);
    expect(() => parseBackup(JSON.stringify({ format: 'cordelia-backup', version: 99 }))).toThrow(/plus récente/);
    expect(() => parseBackup(serialize({ ...before, skills: [{ ...before.skills[0]!, mastery: 7 }] }, 0))).toThrow(/abîmée/);
    expect(await loadAll()).toEqual(before);
  });
});
