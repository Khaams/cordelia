import { useRef, useState } from 'react';
import type { Sensitivity } from '../audio/dsp/validator.ts';
import { parseBackup, serialize, shareBackup, shareJournal } from '../data/backup.ts';
import { LESSONS } from '../data/curriculum.ts';
import { allAttempts } from '../data/journal.ts';
import { eraseEverything, restore, saveSettings, snapshot, useData } from '../data/store.ts';
import { STRINGS, type Notation } from '../music/theory.ts';
import { STAGE_LABEL, stageOf } from '../practice/adaptive.ts';
import { toCsv } from '../practice/attempts.ts';
import { minutesPerDay, streak } from '../practice/progress.ts';
import { Fretboard, type Marker } from '../ui/Fretboard.tsx';
import { Icon } from '../ui/Icon.tsx';
import { describeSkill } from '../ui/skills.ts';

export function Progress({ onDiagnostic }: { onDiagnostic: () => void }) {
  const { sessions, lessons, skills, settings, storageError } = useData();
  const now = Date.now();
  const stars = [...lessons.values()].reduce((a, l) => a + l.stars, 0);
  const minutes = sessions.reduce((a, s) => a + s.durationMs, 0) / 60000;
  const notes = sessions.reduce((a, s) => a + s.notes, 0);
  const days = streak(sessions, now);

  const mastery: Marker[] = STRINGS.flatMap((string) => Array.from({ length: 9 }, (_, fret) => {
    const s = skills.get(`pos:${string}:${fret}`);
    return s ? [{ string, fret, tone: 'lit' as const, label: String(Math.round(s.mastery * 100)), strength: 0.3 + 0.7 * s.mastery }] : [];
  }).flat());
  const weak = [...skills.values()].filter((s) => s.attempts + s.helped >= 3 && s.mastery < 0.75).sort((a, b) => a.mastery - b.mastery).slice(0, 5);
  const solid = [...skills.values()].filter((s) => stageOf(s) === 'consolide').length;
  return (
    <div className="screen">
      <h1>Progrès</h1>
      {storageError && <div className="alert" role="alert">La progression ne peut pas être enregistrée sur cet appareil ({storageError}). Quitte la navigation privée ou libère de l’espace, puis relance l’application.</div>}
      <dl className="tiles">
        <div><dt>Série en cours</dt><dd>{days} <small>{days > 1 ? 'jours' : 'jour'}</small></dd></div>
        <div><dt>Temps de jeu</dt><dd>{minutes < 100 ? Math.round(minutes) : (minutes / 60).toFixed(1)} <small>{minutes < 100 ? 'min' : 'h'}</small></dd></div>
        <div><dt>Notes travaillées</dt><dd>{notes.toLocaleString('fr')}</dd></div>
        <div><dt>Étoiles</dt><dd>{stars} <small>sur {LESSONS.length * 3}</small></dd></div>
      </dl>
      {sessions.length > 0 && <Minutes days={minutesPerDay(sessions, now, 14)} goal={settings.dailyGoal} />}
      <section>
        <h2>Maîtrise du manche</h2>
        {mastery.length ? (
          <>
            <p className="goal">Réussite récente sans aide sur chaque case, en pour cent. {solid} {solid > 1 ? 'compétences consolidées' : 'compétence consolidée'} sur plusieurs jours.</p>
            <Fretboard frets={8} markers={mastery} label={`Maîtrise : ${mastery.map((m) => `corde ${m.string} case ${m.fret} ${m.label} %`).join(', ')}`} />
          </>
        ) : <p className="goal">Joue une première leçon : les cases travaillées s’allumeront ici.</p>}
      </section>
      {weak.length > 0 && (
        <section>
          <h2>Points à travailler</h2>
          <ul className="weak">{weak.map((s) => <li key={s.id}><span>{describeSkill(s.id, settings.notation)}</span><b>{STAGE_LABEL[stageOf(s)]}</b><small>{s.correct} sur {s.attempts} sans aide, {s.helped} avec aide</small></li>)}</ul>
        </section>
      )}
      <Backup />
      <section className="settings">
        <h2>Réglages</h2>
        <label>Nom des notes<select value={settings.notation} onChange={(e) => void saveSettings({ notation: e.target.value as Notation })}><option value="fr">Do ré mi</option><option value="en">C D E</option></select></label>
        <label>La de référence<select value={settings.a4} onChange={(e) => void saveSettings({ a4: Number(e.target.value) })}>{[432, 435, 438, 440, 441, 442, 443, 444].map((v) => <option key={v} value={v}>{v} Hz</option>)}</select></label>
        <label>Écoute du micro<select value={settings.sensitivity} onChange={(e) => void saveSettings({ sensitivity: e.target.value as Sensitivity })}><option value="souple">Souple, pièce calme</option><option value="equilibre">Équilibrée</option><option value="strict">Stricte, lieu bruyant</option></select></label>
        <label>Objectif quotidien<select value={settings.dailyGoal} onChange={(e) => void saveSettings({ dailyGoal: Number(e.target.value) })}>{[5, 10, 15, 20, 30, 45].map((v) => <option key={v} value={v}>{v} min</option>)}</select></label>
        <label>Garder l’écran allumé<input type="checkbox" checked={settings.wakeLock} onChange={(e) => void saveSettings({ wakeLock: e.target.checked })} /></label>
        <button className="row-button" onClick={onDiagnostic}>
          <span>Diagnostic et calibrage<small>{settings.roundTrip === null ? 'Latence non mesurée sur cet appareil' : `Latence mesurée : ${Math.round(settings.roundTrip * 1000)} ms`}</small></span>
          <Icon name="gear" />
        </button>
      </section>
    </div>
  );
}

function Minutes({ days, goal }: { days: ReturnType<typeof minutesPerDay>; goal: number }) {
  const [active, setActive] = useState<number | null>(null);
  const W = 700, H = 190, base = 156, top = 16, slot = W / days.length;
  const max = Math.max(goal * 1.3, ...days.map((d) => d.minutes));
  const y = (m: number): number => base - (m / max) * (base - top);
  const date = (ts: number): string => new Date(ts).toLocaleDateString('fr', { weekday: 'short', day: 'numeric', month: 'short' });
  const shown = active === null ? null : days[active]!;
  return (
    <section>
      <h2>Minutes par jour</h2>
      <p className="goal" aria-live="polite">{shown ? `${date(shown.ts)} : ${Math.round(shown.minutes)} min` : `Quatorze derniers jours. Le trait marque l’objectif de ${goal} min.`}</p>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={days.map((d) => `${date(d.ts)} ${Math.round(d.minutes)} minutes`).join(', ')} onPointerLeave={() => setActive(null)}>
        <line x1={0} x2={W} y1={base} y2={base} stroke="#5c5147" />
        {days.map((d, i) => {
          const h = Math.max(0, base - y(d.minutes)), x = i * slot + slot / 2 - 12, r = Math.min(4, h);
          return (
            <g key={d.key}>
              {h > 0 && <path d={`M${x} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${24 - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill="#ffb02e" opacity={active === null || active === i ? 1 : 0.45} />}
              <text x={i * slot + slot / 2} y={H - 10} className={i === days.length - 1 ? 'today' : undefined}>{new Date(d.ts).toLocaleDateString('fr', { weekday: 'narrow' })}</text>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} />
            </g>
          );
        })}
        <line x1={0} x2={W} y1={y(goal)} y2={y(goal)} stroke="#f3e8d4" strokeWidth={1.5} strokeDasharray="5 6" opacity={0.6} pointerEvents="none" />
      </svg>
    </section>
  );
}

function Backup() {
  const { settings, sessions } = useData();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const exportNow = async (): Promise<void> => {
    const now = Date.now(), r = await shareBackup(serialize(await snapshot(), now), now);
    if (r === 'cancelled') return;
    // Avant l'écriture en base : un message tardif recouvrirait celui d'un import lancé entre-temps.
    setStatus({ text: r === 'shared' ? 'Sauvegarde transmise.' : 'Sauvegarde téléchargée.', ok: true });
    await saveSettings({ lastBackup: now });
  };
  const exportJournal = async (): Promise<void> => {
    const rows = await allAttempts();
    if (!rows.length) { setStatus({ text: 'Le journal est vide : joue d’abord un exercice.', ok: false }); return; }
    const r = await shareJournal(toCsv(rows), Date.now());
    if (r !== 'cancelled') setStatus({ text: `Journal de ${rows.length} tentatives ${r === 'shared' ? 'transmis' : 'téléchargé'}.`, ok: true });
  };
  const erase = async (): Promise<void> => {
    if (!confirm('Effacer toute la progression, le journal et les compositions de cet appareil ? Cette action est définitive. Exporte d’abord une sauvegarde si tu veux pouvoir revenir en arrière.')) return;
    await eraseEverything();
    setStatus({ text: 'Toutes les données de cet appareil sont effacées.', ok: true });
  };
  const importFile = async (file: File): Promise<void> => {
    try {
      const data = parseBackup(await file.text());
      if (!confirm(`Remplacer la progression de cet appareil par cette sauvegarde (${data.sessions.length} séances, ${data.lessons.length} leçons) ?`)) return;
      await restore(data);
      setStatus({ text: 'Progression restaurée.', ok: true });
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : String(e), ok: false });
    }
  };
  const age = settings.lastBackup ? Math.floor((Date.now() - settings.lastBackup) / 86_400_000) : null;
  const last = age === null ? (sessions.length ? 'Elle n’a encore jamais été sauvegardée.' : '') : age === 0 ? 'Dernière sauvegarde aujourd’hui.' : `Dernière sauvegarde il y a ${age} jour${age > 1 ? 's' : ''}.`;
  return (
    <section className="backup">
      <h2>Sauvegarde</h2>
      <p className="goal">Ta progression n’existe que sur cet appareil. {last}</p>
      <div className="controls">
        <button className="primary" onClick={() => void exportNow()}><Icon name="share" /> Exporter</button>
        <button onClick={() => input.current?.click()}>Importer un fichier</button>
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
      </div>
      <div className="controls small">
        <button className="ghost" onClick={() => void exportJournal()}>Journal détaillé (CSV)</button>
        <button className="ghost" onClick={() => void erase()}>Effacer mes données</button>
      </div>
      {status && <p className={`feedback ${status.ok ? 'good' : 'bad'}`} role="status">{status.text}</p>}
    </section>
  );
}
