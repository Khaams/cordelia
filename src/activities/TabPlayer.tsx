import { useEffect, useMemo, useRef, useState } from 'react';
import { hit as drum } from '../audio/drums.ts';
import { engine } from '../audio/engine.ts';
import { timeOfBeat, Transport } from '../audio/transport.ts';
import { getData, recordAttempt, saveSettings, useData } from '../data/store.ts';
import type { Score } from '../music/tab.ts';
import { noteName, ORDINAL, type StringNumber } from '../music/theory.ts';
import { FOREIGN } from '../audio/dsp/validator.ts';
import { nextTempo, weakestBar } from '../practice/adaptive.ts';
import { errorKind } from '../practice/attempts.ts';
import { starsFor, summarizeTiming, TimedMatcher, type TimedHit } from '../practice/evaluators.ts';
import { INK, IVORY, STRING_COLORS } from '../ui/colors.ts';
import { Fretboard } from '../ui/Fretboard.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useCanvas, useEngine, useNote, useObservation, useRaf } from '../ui/hooks.ts';
import { pieceSkill, positionSkill, type ActivityProps } from './types.ts';
import { summarize, useTarget } from './useTarget.ts';

type Mark = 'good' | 'late' | 'bad' | 'unclear' | null;
/** `null` : le son ne permettait pas de juger cette note. */
interface Played { bar: number; ok: boolean | null }
interface Props extends ActivityProps { score: Score; mode: 'wait' | 'tempo' }

/** Latence supposée tant que l'appareil n'a pas été calibré : la fenêtre de jeu est alors élargie. */
const DEFAULT_ROUND_TRIP = 0.06;

/** Tablature défilante. `wait` : elle attend chaque note juste. `tempo` : elle suit le métronome. */
export function TabPlayer({ score, mode, onDone, onProgress, resume, exercise }: Props) {
  const { settings } = useData();
  const { mic } = useEngine();
  const [phase, setPhase] = useState<'ready' | 'playing' | 'demo' | 'done'>('ready');
  // Seul le mode attente se reprend au milieu d'un morceau : au tempo, on repart avec le décompte.
  const saved = useRef(mode === 'wait' && Array.isArray(resume?.state) && resume.done < score.notes.length ? (resume.state as Played[]) : null);
  const [index, setIndex] = useState(saved.current?.length ?? 0);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'good' | 'bad' } | null>(null);
  const [combo, setCombo] = useState(0);
  const [tempo, setTempo] = useState(() => getData().settings.tempo[score.id] ?? (mode === 'tempo' ? 0.75 : 1));
  const bpm = Math.round(score.bpm * tempo);

  const view = useRef({ beat: -1, marks: score.notes.map((): Mark => null), flash: 0, flashString: 1 as StringNumber });
  const results = useRef<Played[]>([]);
  const matcher = useRef<TimedMatcher | null>(null);
  const transport = useRef<Transport | null>(null);
  const barOf = (i: number): number => Math.floor(score.notes[i]!.beat / score.beatsPerBar + 1e-6);

  const reset = (): void => {
    transport.current?.stop();
    engine.stopSounds();
    const from = saved.current ?? [];
    saved.current = null;
    results.current = [...from];
    view.current.marks = score.notes.map((_, i) => (from[i] ? (from[i].ok === null ? 'unclear' : from[i].ok ? 'good' : 'late') : null));
    setIndex(from.length);
    setFailed(false);
    setCombo(0);
    setMessage(null);
  };
  const tally = (): { good: number; judged: number } => ({ good: results.current.filter((r) => r.ok).length, judged: results.current.filter((r) => r.ok !== null).length });
  const finish = (timing: ReturnType<typeof summarizeTiming>, summary: string): void => {
    setPhase('done');
    const { good, judged } = tally(), accuracy = good / Math.max(1, judged), m = mode === 'tempo' ? matcher.current : null;
    const misses = m?.misses.filter((x) => x !== null) ?? [], piece = pieceSkill(score.id, mode), unclear = score.notes.length - judged;
    // Le morceau entier est une compétence à part : enchaîner n'est pas la même chose que connaître chaque case.
    recordAttempt({ activity: mode === 'tempo' ? 'tempo' : 'tab', exercise: exercise ?? score.id, skills: [piece], evaluated: judged >= score.notes.length * 0.6 ? [piece] : [], assistance: 'aucune', result: judged < score.notes.length * 0.6 ? 'non-evaluable' : starsFor(accuracy) >= 2 ? 'reussi' : 'echoue', bpm: mode === 'tempo' ? bpm : undefined, difficulty: score.notes.length, performance: mode === 'tempo' });
    const errors = m
      ? { insertions: m.insertions, omissions: misses.filter((x) => x.why === 'omission').length, substitutions: misses.filter((x) => x.why === 'substitution').length, unclear }
      : { insertions: 0, omissions: 0, substitutions: judged - good, unclear };
    setTimeout(() => onDone({ accuracy, notes: score.notes.length, timing, weakBar: weakestBar(results.current.filter((r): r is { bar: number; ok: boolean } => r.ok !== null)), summary, errors }), 700);
  };

  /* ---- Mode attente ---- */
  const waiting = mode === 'wait' && phase === 'playing';
  const target = score.notes[index];
  useTarget(waiting && target ? target.midi : null, index, {
    hit: (e, ms, acoustic, credited) => {
      if (!target) return;
      const skill = positionSkill(target.string, target.fret), ok = failed ? false : credited ? true : null;
      // La tablature montre où jouer : c'est de la technique guidée, pas la preuve que la case est connue par cœur.
      recordAttempt({ activity: 'tab', exercise: exercise ?? score.id, skills: [skill], evaluated: credited ? [skill] : [], assistance: failed ? 'indice' : 'guide', result: credited ? 'reussi' : 'non-evaluable', responseMs: ms, target: target.midi, heard: e.midi, cents: Math.round(e.cents), acoustic });
      results.current.push({ bar: barOf(index), ok });
      view.current.marks[index] = ok === null ? 'unclear' : ok ? 'good' : 'late';
      view.current.flash = 1;
      view.current.flashString = target.string;
      setCombo(failed ? 0 : combo + 1);
      setMessage(null);
      setFailed(false);
      const { good, judged } = tally();
      if (index + 1 < score.notes.length) {
        setIndex(index + 1);
        onProgress?.({ done: index + 1, total: score.notes.length, correct: good, unclear: results.current.length - judged, state: [...results.current] });
      } else finish(null, `${good} notes sur ${judged} justes du premier coup.`);
    },
    wrong: (e, ms, acoustic) => {
      if (target) recordAttempt({ activity: 'tab', exercise: exercise ?? score.id, skills: [positionSkill(target.string, target.fret)], evaluated: [positionSkill(target.string, target.fret)], assistance: failed ? 'indice' : 'guide', result: 'echoue', error: errorKind(target.midi, e.midi), responseMs: ms, target: target.midi, heard: e.midi, acoustic });
      setFailed(true);
      setCombo(0);
      setMessage({ text: target && (e.midi - target.midi) % 12 === 0 ? 'Bonne note, autre octave' : `C’était ${noteName(e.midi, settings.notation)}`, tone: 'bad' });
    },
  });

  /* ---- Mode tempo et démonstration ---- */
  const run = (kind: 'playing' | 'demo'): void => {
    void engine.unlock().then(() => {
      reset();
      const countIn = kind === 'demo' ? 0 : score.beatsPerBar;
      const t = new Transport({
        bpm, stepsPerBeat: 1,
        onStep: (step, time) => {
          if (step < countIn + score.totalBeats) drum(step % score.beatsPerBar === 0 ? 'accent' : 'click', time, getData().settings.clickVolume * (kind === 'demo' ? 0.4 : 1));
        },
      });
      transport.current = t;
      t.start();
      const zero = timeOfBeat(countIn, t.startTime, bpm);
      if (kind === 'demo') score.notes.forEach((n) => engine.pluck(n.midi, timeOfBeat(n.beat, zero, bpm), { duration: Math.max(0.5, (n.duration * 60) / bpm + 0.3) }));
      else {
        const s = getData().settings;
        matcher.current = new TimedMatcher(score.notes.map((n) => ({ time: timeOfBeat(n.beat, zero, bpm), midi: n.midi })), s.roundTrip ?? DEFAULT_ROUND_TRIP, s.roundTrip === null ? 0.26 : 0.2);
        engine.listenNow();
      }
      view.current.beat = -countIn;
      setPhase(kind);
    });
  };
  const start = (): void => {
    if (mode === 'tempo') { run('playing'); return; }
    reset();
    engine.stopSounds();
    engine.listenNow();
    setPhase('playing');
  };

  // Mains libres : n'importe quelle note de guitare lance l'exercice. Une voix, non.
  useNote(() => { if (phase === 'ready') start(); });
  const note = (h: TimedHit | null, i: number, o: Partial<Parameters<typeof recordAttempt>[0]>): void => {
    const n = score.notes[i]!, skill = positionSkill(n.string, n.fret), calibrated = settings.roundTrip !== null;
    const result = o.result ?? (h?.credited ? 'reussi' : 'non-evaluable');
    recordAttempt({
      activity: 'tempo', exercise: exercise ?? score.id, skills: [skill], evaluated: result === 'non-evaluable' ? [] : [skill], assistance: 'guide', performance: true, result, bpm, target: n.midi,
      ...(h ? { heard: h.event.midi, cents: Math.round(h.event.cents), acoustic: summarize(h.event, 0), ...(calibrated ? { rhythmMs: Math.round(h.delta * 1000) } : {}) } : {}), ...o,
    });
  };
  useObservation((e) => {
    if (phase !== 'playing' || mode !== 'tempo' || !matcher.current || e.revises) return;
    const h = matcher.current.note(e);
    if (!h) { if ((transport.current?.beat ?? 0) > score.beatsPerBar) setCombo(0); return; }
    const n = score.notes[h.index]!;
    view.current.marks[h.index] = h.credited ? 'good' : 'unclear';
    view.current.flash = 1;
    view.current.flashString = n.string;
    results.current.push({ bar: barOf(h.index), ok: h.credited ? true : null });
    note(h, h.index, {});
    setCombo((c) => c + 1);
  });

  useRaf(() => {
    const v = view.current, t = transport.current;
    v.flash *= 0.9;
    if (mode === 'wait' && phase !== 'demo') {
      const goal = phase === 'ready' ? -0.6 : target?.beat ?? score.totalBeats;
      v.beat += (goal - v.beat) * 0.16;
      return;
    }
    if (!t?.running) return;
    const countIn = phase === 'demo' ? 0 : score.beatsPerBar;
    v.beat = t.beat - countIn;
    if (phase === 'demo') {
      if (v.beat > score.totalBeats + 0.5) { t.stop(); v.beat = -0.6; setPhase('ready'); }
      return;
    }
    const m = matcher.current;
    if (!m) return;
    for (const miss of m.expire(engine.now, engine.foreign >= FOREIGN)) {
      const unclear = miss.why === 'non-evaluable';
      v.marks[miss.index] = unclear ? 'unclear' : 'bad';
      results.current.push({ bar: barOf(miss.index), ok: unclear ? null : false });
      note(null, miss.index, unclear ? { result: 'non-evaluable' } : { result: 'echoue', error: miss.why as 'omission' | 'substitution', ...(miss.heard === undefined ? {} : { heard: miss.heard }) });
      if (!unclear) setCombo(0);
    }
    const next = score.notes.findIndex((n) => n.beat >= v.beat - 0.15);
    if (next >= 0 && next !== index) setIndex(next);
    if (phase === 'playing' && results.current.length >= score.notes.length) {
      t.stop();
      const timing = settings.roundTrip === null ? null : summarizeTiming(m.hits.flatMap((h) => (h?.credited ? [h.delta] : [])));
      // Trop de notes impossibles à juger : le tempo ne bouge pas.
      const { judged } = tally(), upcoming = judged >= score.notes.length * 0.6 ? nextTempo(tempo, m.accuracy) : tempo;
      void saveSettings({ tempo: { ...getData().settings.tempo, [score.id]: upcoming } });
      finish(timing, upcoming > tempo ? `Prochain passage à ${Math.round(score.bpm * upcoming)} BPM, un peu plus vite.` : upcoming < tempo ? `Prochain passage à ${Math.round(score.bpm * upcoming)} BPM, pour consolider.` : 'Même tempo au prochain passage.');
    }
  });

  // Interruption en plein morceau : on s'arrête proprement plutôt que de compter des fautes fictives.
  useEffect(() => {
    if (mic === 'on' || phase === 'ready' || phase === 'done' || (phase === 'playing' && mode === 'wait')) return;
    reset();
    setPhase('ready');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mic]);
  useEffect(() => () => { transport.current?.stop(); engine.stopSounds(); }, []);

  const canvas = useCanvas((g, w, h) => drawTab(g, w, h, score, view.current, mode === 'wait' && phase === 'playing' ? index : -1));
  const marker = useMemo(() => (phase !== 'done' && target ? [{ string: target.string, fret: target.fret, tone: 'target' as const }] : []), [phase, target]);
  const frets = Math.max(5, ...score.notes.map((n) => n.fret));

  return (
    <div className="activity tab-player">
      <div className="tab-head">
        {phase === 'playing' && mode === 'wait' && target
          ? <h2>{ORDINAL[target.string]} corde, {target.fret ? `case ${target.fret}` : 'à vide'}</h2>
          : <p>{score.credit}</p>}
        <div className="tab-status" aria-live="polite">
          {message ? <span className={`feedback ${message.tone}`}>{message.text}</span>
            : combo >= 3 ? <span className="combo">Série de {combo}</span>
              : null}
        </div>
      </div>
      <canvas ref={canvas} className="tab-canvas" role="img" aria-label={`Tablature de ${score.title}`} />
      <Fretboard frets={frets} notation={settings.notation} markers={marker} ringing={phase === 'playing' ? (target?.string as StringNumber | undefined) ?? null : null} />
      <div className="controls">
        {phase === 'ready' && <>
          <button className="primary" onClick={start}><Icon name="play" fill /> Commencer</button>
          <span className="or">ou joue une note</span>
        </>}
        {phase !== 'ready' && phase !== 'done' && <button onClick={() => { reset(); setPhase('ready'); }}><Icon name="stop" fill /> Arrêter</button>}
        {phase === 'ready' && <button onClick={() => run('demo')}><Icon name="ear" /> Écouter</button>}
        {phase === 'ready' && (
          <div className="stepper" role="group" aria-label="Tempo">
            <button aria-label="Ralentir" onClick={() => setTempo(Math.max(0.5, Math.round((tempo - 0.05) * 100) / 100))}>−</button>
            <output>{bpm} <small>BPM</small></output>
            <button aria-label="Accélérer" onClick={() => setTempo(Math.min(1.2, Math.round((tempo + 0.05) * 100) / 100))}>+</button>
          </div>
        )}
      </div>
    </div>
  );
}

function drawTab(g: CanvasRenderingContext2D, w: number, h: number, score: Score, v: { beat: number; marks: Mark[]; flash: number; flashString: StringNumber }, current: number): void {
  const shortest = Math.min(...score.notes.map((n) => n.duration));
  const ppb = Math.max(Math.min(w / 6, 190), 74 / shortest);
  const x0 = Math.round(w * 0.24), top = Math.max(h * 0.13, 52), gap = (h * 0.89 - top) / 5;
  const y = (s: number): number => top + (s - 1) * gap;
  const x = (beat: number): number => x0 + (beat - v.beat) * ppb;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  for (let b = Math.floor(v.beat - x0 / ppb); b <= v.beat + w / ppb + 1; b++) {
    if (b < 0 || b > score.totalBeats) continue;
    const bar = b % score.beatsPerBar === 0;
    g.fillStyle = bar ? 'rgba(243,232,212,.5)' : 'rgba(243,232,212,.13)';
    g.fillRect(x(b) - (bar ? 1.5 : 1) - ppb * 0.14, top - gap * 0.35, bar ? 3 : 2, gap * 5.7);
    if (bar && b < score.totalBeats) {
      g.fillStyle = '#b3a595';
      g.font = '600 17px "Bricolage Grotesque Variable", sans-serif';
      g.fillText(String(b / score.beatsPerBar + 1), x(b) - ppb * 0.14, 14);
    }
  }
  for (let s = 1 as number; s <= 6; s++) {
    g.strokeStyle = STRING_COLORS[s as StringNumber];
    g.globalAlpha = 0.55;
    g.lineWidth = 1.4 + s * 0.5;
    g.beginPath();
    g.moveTo(0, y(s));
    g.lineTo(w, y(s));
    g.stroke();
  }
  g.globalAlpha = 1;

  const beam = g.createLinearGradient(x0 - 60, 0, x0 + 60, 0);
  beam.addColorStop(0, 'rgba(255,176,46,0)');
  beam.addColorStop(0.5, `rgba(255,176,46,${0.16 + 0.3 * v.flash})`);
  beam.addColorStop(1, 'rgba(255,176,46,0)');
  g.fillStyle = beam;
  g.fillRect(x0 - 60, 0, 120, h);
  g.fillStyle = '#ffb02e';
  g.fillRect(x0 - 2, 0, 4, h);

  const size = Math.min(64, gap * 0.94);
  score.notes.forEach((n, i) => {
    const nx = x(n.beat), width = Math.max(size, n.duration * ppb - 10);
    if (nx > w + 60 || nx + width < -60) return;
    const mark = v.marks[i], color = mark === 'good' ? IVORY : mark === 'late' ? '#a08f7a' : mark === 'unclear' ? '#6f7f95' : mark === 'bad' ? '#8a4a43' : STRING_COLORS[n.string];
    const boost = i === current ? 1.1 + 0.05 * Math.sin(performance.now() / 160) : 1, s = size * boost;
    g.globalAlpha = mark ? 0.75 : 1;
    g.fillStyle = color;
    if (n.duration * ppb - 10 > size + 8) {
      g.globalAlpha *= 0.4;
      g.beginPath();
      g.roundRect(nx, y(n.string) - size * 0.2, width - size / 2, size * 0.4, size * 0.2);
      g.fill();
      g.globalAlpha = mark ? 0.75 : 1;
    }
    if (i === current) { g.shadowColor = color; g.shadowBlur = 26; }
    g.beginPath();
    g.roundRect(nx - s / 2, y(n.string) - s / 2, s, s, s * 0.34);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = INK;
    g.font = `800 ${Math.round(s * 0.62)}px "Bricolage Grotesque Variable", sans-serif`;
    g.fillText(String(n.fret), nx, y(n.string) + s * 0.03);
  });
  g.globalAlpha = 1;
  if (v.flash > 0.05) {
    g.strokeStyle = STRING_COLORS[v.flashString];
    g.globalAlpha = v.flash;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(x0, y(v.flashString), (1 - v.flash) * gap * 1.6 + gap * 0.5, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
  }
  if (v.beat < -0.7) { // décompte
    const left = Math.ceil(-v.beat);
    g.fillStyle = 'rgba(23,18,15,.6)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffb02e';
    g.font = `800 ${Math.round(h * 0.6)}px "Bricolage Grotesque Variable", sans-serif`;
    g.fillText(String(left), w / 2, h / 2);
  }
}
