import { useMemo, useState } from 'react';
import { CURRICULUM, LESSONS, lessonById } from '../data/curriculum.ts';
import { forgetPaused, useData } from '../data/store.ts';
import { currentLesson, dayKey, streak } from '../practice/progress.ts';
import { reviewPlan } from '../practice/review.ts';
import { Icon } from '../ui/Icon.tsx';
import { describeSkill } from '../ui/skills.ts';
import type { RunRequest } from './Runner.tsx';

/** Les cases du manche sont les huit semaines, les repères sont les leçons. */
export function Path({ onRun }: { onRun: (r: RunRequest) => void }) {
  const { lessons, sessions, settings, skills, paused } = useData();
  const currentId = currentLesson(LESSONS.map((l) => l.id), lessons) ?? LESSONS[LESSONS.length - 1]!.id;
  const currentWeek = CURRICULUM.findIndex((w) => w.lessons.some((l) => l.id === currentId));
  const [picked, setPicked] = useState<number | null>(null);
  const weekIndex = picked ?? currentWeek, week = CURRICULUM[weekIndex]!, current = lessonById(currentId)!;
  const now = Date.now();
  const today = sessions.filter((s) => dayKey(s.ts) === dayKey(now)).reduce((m, s) => m + s.durationMs, 0) / 60000;
  const days = streak(sessions, now);
  const run = (id: string): void => { const l = lessonById(id)!; onRun({ ...l, lessonId: l.id }); };

  const reviews = useMemo(() => reviewPlan(skills, Date.now()), [skills]);
  const latest = paused[0];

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

      {latest && (
        <section className="review resume">
          <div><strong>Reprendre : {(latest.request as RunRequest).title}</strong><p className="goal">Arrêté à {latest.done} sur {latest.total}.</p></div>
          <button className="primary" onClick={() => onRun(latest.request as RunRequest)}>Reprendre</button>
          <button className="ghost" onClick={() => void forgetPaused(latest.key)}>Oublier</button>
        </section>
      )}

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

      {reviews.length > 0 && (
        <section className="reviews">
          <h2>À consolider</h2>
          {reviews.map((r) => (
            <div className="review" key={r.id}>
              <div><strong>{r.title}</strong><p className="goal">{r.reason}. {r.skills.length > 1 && r.id === 'pos' ? r.skills.map((id) => describeSkill(id, settings.notation).split(',')[0]).join(', ') : ''}</p></div>
              <button onClick={() => onRun({ title: r.title, lessonId: null, activity: r.activity })}>Réviser</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
