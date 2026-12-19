import { useMemo, useState } from 'react';
import { CURRICULUM, LESSONS, lessonById } from '../data/curriculum.ts';
import { useData } from '../data/store.ts';
import { midiAt, noteName, type Position, type StringNumber } from '../music/theory.ts';
import { need } from '../practice/adaptive.ts';
import { currentLesson, dayKey, streak } from '../practice/progress.ts';
import { Icon } from '../ui/Icon.tsx';
import type { RunRequest } from './Runner.tsx';

/** Les cases du manche sont les huit semaines, les repères sont les leçons. */
export function Path({ onRun }: { onRun: (r: RunRequest) => void }) {
  const { lessons, sessions, settings, skills } = useData();
  const currentId = currentLesson(LESSONS.map((l) => l.id), lessons) ?? LESSONS[LESSONS.length - 1]!.id;
  const currentWeek = CURRICULUM.findIndex((w) => w.lessons.some((l) => l.id === currentId));
  const [picked, setPicked] = useState<number | null>(null);
  const weekIndex = picked ?? currentWeek, week = CURRICULUM[weekIndex]!, current = lessonById(currentId)!;
  const now = Date.now();
  const today = sessions.filter((s) => dayKey(s.ts) === dayKey(now)).reduce((m, s) => m + s.durationMs, 0) / 60000;
  const days = streak(sessions, now);
  const run = (id: string): void => { const l = lessonById(id)!; onRun({ ...l, lessonId: l.id }); };

  const weak = useMemo(() => [...skills.values()]
    .filter((s) => s.id.startsWith('pos:') && s.attempts >= 2)
    .map((s) => ({ s, n: need(s, Date.now()) })).sort((a, b) => b.n - a.n).slice(0, 6)
    .map(({ s }): Position => { const [, string, fret] = s.id.split(':'); return { string: Number(string) as StringNumber, fret: Number(fret) }; }), [skills]);

  return (
    <div className="screen path">
      <section className="hero">
        <div>
          <p className="kicker">Semaine {currentWeek + 1}, {CURRICULUM[currentWeek]!.title.toLowerCase()}</p>
          <h1>{current.title}</h1>
          <p className="goal">{current.goal}</p>
        </div>
        <div className="hero-side">
          <button className="primary big" onClick={() => run(currentId)}><Icon name="play" fill /> Jouer</button>
          <div className="today">
            <span className={days ? 'lit' : ''}><Icon name="flame" /> {days} {days > 1 ? 'jours' : 'jour'}</span>
            <span>{Math.floor(today)} min sur {settings.dailyGoal} aujourd’hui</span>
          </div>
        </div>
      </section>

      <nav className="neck" aria-label="Les huit semaines">
        {CURRICULUM.map((w, i) => (
          <button key={w.number} className={`fret ${i === weekIndex ? 'on' : ''}`} aria-pressed={i === weekIndex} onClick={() => setPicked(i)} aria-label={`Semaine ${w.number}, ${w.title}`}>
            {w.lessons.map((l, k) => {
              const stars = lessons.get(l.id)?.stars ?? 0;
              return <i key={l.id} className={`dot s${k + 1} ${stars ? 'won' : ''} ${l.id === currentId ? 'now' : ''}`} style={{ left: `${14 + k * 18}%`, top: `${12 + k * 18}%` }} />;
            })}
            <span>{w.number}</span>
          </button>
        ))}
      </nav>

      <section className="week">
        <h2>Semaine {week.number} <span>{week.title}</span></h2>
        <p className="goal">{week.promise}</p>
        <div className="lessons">
          {week.lessons.map((l) => {
            const p = lessons.get(l.id);
            return (
              <button key={l.id} className={`lesson ${l.id === currentId ? 'now' : ''}`} onClick={() => run(l.id)}>
                <strong>{l.title}</strong>
                <span>{l.goal}</span>
                <em aria-label={`${p?.stars ?? 0} étoiles sur 3`}>{[1, 2, 3].map((n) => <i key={n} className={n <= (p?.stars ?? 0) ? 'won' : ''}><Icon name="star" size={22} fill /></i>)}</em>
              </button>
            );
          })}
        </div>
      </section>

      {weak.length >= 3 && (
        <section className="review">
          <div><h2>À consolider</h2><p className="goal">{weak.map((p) => noteName(midiAt(p), settings.notation)).join(', ')}</p></div>
          <button onClick={() => onRun({ title: 'Révision ciblée', lessonId: null, activity: { kind: 'hunt', pool: weak, count: 12 } })}>Réviser 12 notes</button>
        </section>
      )}
    </div>
  );
}
