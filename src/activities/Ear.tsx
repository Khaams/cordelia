import { useCallback, useEffect, useRef, useState } from 'react';
import { engine } from '../audio/engine.ts';
import { getData, recordAttempt, useData } from '../data/store.ts';
import { intervalName, midiAt, noteName, ORDINAL, type Position } from '../music/theory.ts';
import { pickNext } from '../practice/adaptive.ts';
import { STRING_COLORS } from '../ui/colors.ts';
import { Fretboard } from '../ui/Fretboard.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Hud } from './Hunt.tsx';
import { intervalSkill, positionSkill, type ActivityProps } from './types.ts';
import { useTarget } from './useTarget.ts';

/** Deux notes jouées, une réponse tactile. Sans micro : peut servir avec un casque, hors de portée de la guitare. */
export function Ear({ mode, intervals, count, onDone }: ActivityProps & { mode: 'direction' | 'interval'; intervals: number[]; count: number }) {
  const make = useCallback((last: number | null) => {
    const interval = pickNext(intervals, intervalSkill, getData().skills, last, Date.now());
    const up = mode === 'interval' || Math.random() < 0.5;
    const low = 48 + Math.floor(Math.random() * 12);
    return { interval, up, first: up ? low : low + interval, second: up ? low + interval : low };
  }, [intervals, mode]);
  const [q, setQ] = useState(() => ({ index: 0, ...make(null) }));
  const [answer, setAnswer] = useState<{ given: string; ok: boolean } | null>(null);
  const correct = useRef(0);
  const started = useRef(0);

  const play = useCallback(() => {
    void engine.unlock().then(() => {
      engine.stopSounds();
      const t = engine.now + 0.08;
      engine.pluck(q.first, t, { duration: 1.1 });
      engine.pluck(q.second, t + 0.85, { duration: 1.5 });
      started.current = performance.now();
    });
  }, [q]);
  useEffect(() => { const id = setTimeout(play, 350); return () => clearTimeout(id); }, [play]);

  const solution = mode === 'direction' ? (q.up ? 'up' : 'down') : String(q.interval);
  const choices = mode === 'direction'
    ? [{ id: 'up', label: 'Plus haut' }, { id: 'down', label: 'Plus bas' }]
    : [...intervals].sort((a, b) => a - b).map((i) => ({ id: String(i), label: intervalName(i) }));

  const choose = (id: string): void => {
    if (answer) return;
    const ok = id === solution;
    if (ok) correct.current++;
    setAnswer({ given: id, ok });
    recordAttempt({ skill: intervalSkill(q.interval), ok, ms: performance.now() - started.current });
    if (!ok) play();
    setTimeout(() => {
      setAnswer(null);
      if (q.index + 1 >= count) onDone({ accuracy: correct.current / count, notes: count, summary: `${correct.current} bonnes réponses sur ${count}.` });
      else setQ({ index: q.index + 1, ...make(q.interval) });
    }, ok ? 900 : 2600);
  };
  return (
    <div className="activity ear">
      <Hud index={q.index} count={count} />
      <button className="listen" onClick={play} aria-label="Réécouter"><Icon name="ear" size={84} /></button>
      <p className="feedback" aria-live="polite">{answer ? (answer.ok ? 'Exact' : `C’était ${mode === 'direction' ? (q.up ? 'plus haut' : 'plus bas') : intervalName(q.interval).toLowerCase()}`) : mode === 'direction' ? 'La deuxième note est…' : 'Quel intervalle entends-tu ?'}</p>
      <div className="choices">
        {choices.map((c) => (
          <button key={c.id} className={answer ? (c.id === solution ? 'good' : c.id === answer.given ? 'bad' : '') : ''} disabled={!!answer} onClick={() => choose(c.id)}>{c.label}</button>
        ))}
      </div>
    </div>
  );
}

/** L'application joue une courte phrase, l'élève la rejoue sur sa guitare. Réponse jugée au micro. */
export function Echo({ pool, length, count, onDone }: ActivityProps & { pool: Position[]; length: number; count: number }) {
  const { settings } = useData();
  const make = useCallback((): Position[] => {
    const out: Position[] = [];
    while (out.length < length) {
      // Pas de grand saut : chaque note reste à une quinte au plus de la précédente.
      const last = out[out.length - 1] ?? null;
      const near = last ? pool.filter((p) => Math.abs(midiAt(p) - midiAt(last)) <= 7) : pool;
      out.push(pickNext(near, (p) => positionSkill(p.string, p.fret), getData().skills, last, Date.now()));
    }
    return out;
  }, [pool, length]);
  const [q, setQ] = useState(() => ({ index: 0, phrase: make(), step: 0, failed: false, turn: 0 }));
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const correct = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { phrase, index } = q;

  const play = useCallback(() => {
    clearTimeout(timer.current);
    setListening(false);
    void engine.unlock().then(() => {
      engine.stopSounds();
      const t = engine.now + 0.1;
      phrase.forEach((p, i) => engine.pluck(midiAt(p), t + i * 0.62, { duration: 0.75 }));
      const end = t + (phrase.length - 1) * 0.62 + 0.75;
      timer.current = setTimeout(() => setListening(true), (end - engine.now + engine.outputLatency + 0.12) * 1000);
    });
  }, [phrase]);
  useEffect(() => { const id = setTimeout(play, 500); return () => { clearTimeout(id); clearTimeout(timer.current); }; }, [play]);

  const current = phrase[q.step]!;
  useTarget(listening ? midiAt(current) : null, index * 100 + q.turn * 10 + q.step, {
    hit: (_, ms) => {
      recordAttempt({ skill: positionSkill(current.string, current.fret), ok: !q.failed, ms });
      if (q.step + 1 < phrase.length) { setQ({ ...q, step: q.step + 1 }); return; }
      if (!q.failed) correct.current++;
      setMessage(q.failed ? 'Trouvé' : 'Parfait');
      setListening(false);
      timer.current = setTimeout(() => {
        setMessage(null);
        if (index + 1 >= count) onDone({ accuracy: correct.current / count, notes: count * length, summary: `${correct.current} phrases sur ${count} rejouées sans faute.` });
        else setQ({ index: index + 1, phrase: make(), step: 0, failed: false, turn: 0 });
      }, 900);
    },
    wrong: (e) => {
      setMessage(`${noteName(e.midi, settings.notation)} : pas celle-ci. Réécoute.`);
      setQ({ ...q, failed: true, step: 0, turn: q.turn + 1 });
      timer.current = setTimeout(play, 1100);
      setListening(false);
    },
  });
  const shown = q.failed ? phrase : phrase.slice(0, 1);
  return (
    <div className="activity">
      <Hud index={index} count={count} />
      <div className="echo-row">
        {phrase.map((p, i) => (
          <div key={i} className={`echo-note ${i < q.step || message === 'Parfait' || message === 'Trouvé' ? 'good' : i === q.step && listening ? 'now' : ''}`} style={{ '--c': STRING_COLORS[p.string] } as React.CSSProperties}>
            {i < q.step || shown.includes(p) ? noteName(midiAt(p), settings.notation) : '?'}
          </div>
        ))}
      </div>
      <p className="feedback" aria-live="polite">{message ?? (listening ? 'À toi' : 'Écoute…')}</p>
      <p className="note">La première note se joue sur la {ORDINAL[phrase[0]!.string]} corde, {phrase[0]!.fret ? `case ${phrase[0]!.fret}` : 'à vide'}.</p>
      <Fretboard frets={5} notation={settings.notation} markers={shown.map((p, i) => ({ ...p, tone: i === q.step && listening ? 'target' as const : 'soft' as const }))} />
      <button className="ghost" onClick={play}>Réécouter</button>
    </div>
  );
}
