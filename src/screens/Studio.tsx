import { useEffect, useRef, useState } from 'react';
import { Jam } from '../activities/Jam.tsx';
import { GROOVES, hit } from '../audio/drums.ts';
import { engine } from '../audio/engine.ts';
import { Transport } from '../audio/transport.ts';
import type { Riff } from '../data/db.ts';
import { addRiff, deleteRiff, getData, saveSettings, useData } from '../data/store.ts';
import { fullName, midiAt, noteName, SCALES, type Position, type ScaleName } from '../music/theory.ts';
import { Fretboard } from '../ui/Fretboard.tsx';
import { Icon } from '../ui/Icon.tsx';
import { MicGate } from '../ui/MicGate.tsx';
import { useNote, useRaf, useWakeLock } from '../ui/hooks.ts';

const TABS = [['rythme', 'Métronome'], ['impro', 'Improviser'], ['riffs', 'Composer'], ['manche', 'Manche']] as const;
type Tab = (typeof TABS)[number][0];

export function Studio() {
  const { settings } = useData();
  const [tab, setTab] = useState<Tab>('rythme');
  useWakeLock(settings.wakeLock);
  return (
    <div className="screen studio">
      <div className="segmented" role="tablist">
        {TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>)}
      </div>
      {tab === 'rythme' && <Metronome />}
      {tab === 'impro' && <Improvise />}
      {tab === 'riffs' && <MicGate><Riffs /></MicGate>}
      {tab === 'manche' && <Explore />}
    </div>
  );
}

function Metronome() {
  const { settings } = useData();
  const [bpm, setBpm] = useState(80);
  const [beats, setBeats] = useState(4);
  const [groove, setGroove] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const transport = useRef<Transport | null>(null);
  const options = useRef({ beats, groove });
  const dots = useRef<HTMLDivElement>(null);
  const taps = useRef<number[]>([]);
  useEffect(() => { options.current = { beats, groove }; }, [beats, groove]);
  useEffect(() => { transport.current?.setBpm(bpm); }, [bpm]);
  useEffect(() => {
    const stop = (): void => { if (document.visibilityState === 'hidden') { transport.current?.stop(); setRunning(false); } };
    document.addEventListener('visibilitychange', stop);
    return () => { document.removeEventListener('visibilitychange', stop); transport.current?.stop(); engine.stopSounds(); };
  }, []);

  const toggle = (): void => {
    if (running) { transport.current?.stop(); engine.stopSounds(); setRunning(false); return; }
    void engine.unlock().then(() => {
      const t = new Transport({
        bpm, stepsPerBeat: 4,
        onStep: (step, time) => {
          const o = options.current, v = getData().settings.clickVolume, g = GROOVES.find((x) => x.id === o.groove);
          if (g) {
            const s = step % 16;
            if (g.kick.includes(s)) hit('kick', time, v);
            if (g.snare.includes(s)) hit('snare', time, v);
            if (g.hat.includes(s)) hit('hat', time, v);
          } else if (step % 4 === 0) hit((step / 4) % o.beats === 0 ? 'accent' : 'click', time, v);
        },
      });
      transport.current = t;
      t.start();
      setRunning(true);
    });
  };
  const count = groove ? 4 : beats;
  useRaf(() => {
    const t = transport.current, nodes = dots.current?.children;
    if (!nodes) return;
    const beat = t?.running ? t.beat : -1, at = Math.floor(beat), phase = beat - at;
    for (let i = 0; i < nodes.length; i++) {
      const on = beat >= 0 && at % nodes.length === i ? Math.max(0, 1 - phase * 1.5) : 0;
      (nodes[i] as HTMLElement).style.setProperty('--on', on.toFixed(3));
    }
  });
  const tap = (): void => {
    const t = performance.now();
    taps.current = taps.current.filter((x) => t - x < 2500).slice(-5).concat(t);
    const a = taps.current;
    if (a.length >= 3) setBpm(Math.max(40, Math.min(220, Math.round((60000 * (a.length - 1)) / (a[a.length - 1]! - a[0]!)))));
  };
  return (
    <div className="metronome">
      <div className="beats" ref={dots}>{Array.from({ length: count }, (_, i) => <i key={`${count}-${i}`} className={i === 0 ? 'first' : ''} />)}</div>
      <div className="tempo">
        <button aria-label="Moins 1" onClick={() => setBpm(Math.max(40, bpm - 1))}>−</button>
        <output><b>{bpm}</b> BPM</output>
        <button aria-label="Plus 1" onClick={() => setBpm(Math.min(220, bpm + 1))}>+</button>
      </div>
      <input type="range" min={40} max={220} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} aria-label="Tempo" />
      <div className="controls">
        <button className="primary big" onClick={toggle}><Icon name={running ? 'stop' : 'play'} fill /> {running ? 'Arrêter' : 'Lancer'}</button>
        <button className="big" onClick={tap}>Taper le tempo</button>
      </div>
      <div className="chips" role="group" aria-label="Accompagnement">
        {[2, 3, 4, 6].map((n) => <button key={n} aria-pressed={!groove && beats === n} onClick={() => { setGroove(null); setBeats(n); }}>{n} temps</button>)}
        {GROOVES.map((g) => <button key={g.id} aria-pressed={groove === g.id} onClick={() => setGroove(g.id)}>{g.name}</button>)}
      </div>
      <label className="volume">Volume<input type="range" min={0} max={1} step={0.05} value={settings.clickVolume} onChange={(e) => void saveSettings({ clickVolume: Number(e.target.value) })} /></label>
    </div>
  );
}

function Improvise() {
  const { settings } = useData();
  const [root, setRoot] = useState(4);
  const [scale, setScale] = useState<ScaleName>('pentatonique mineure');
  return (
    <>
      <div className="selects">
        <label>Tonique<select value={root} onChange={(e) => setRoot(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{noteName(i, settings.notation)}</option>)}</select></label>
        <label>Gamme<select value={scale} onChange={(e) => setScale(e.target.value as ScaleName)}>{Object.keys(SCALES).map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <MicGate><Jam key={`${root}-${scale}`} root={root} scale={scale} /></MicGate>
    </>
  );
}

function Riffs() {
  const { riffs, settings } = useData();
  const [take, setTake] = useState<Riff['notes'] | null>(null);
  const [recording, setRecording] = useState(false);
  const start = useRef(0);
  useNote((e) => {
    if (e.revises) { setTake((t) => (t?.length ? [...t.slice(0, -1), { ...t[t.length - 1]!, midi: e.midi }] : t)); return; }
    setTake((t) => {
      if (!t?.length) start.current = e.onsetTime;
      return [...(t ?? []), { t: Math.max(0, e.onsetTime - start.current), midi: e.midi }];
    });
  }, recording, true);
  const play = (notes: Riff['notes']): void => {
    void engine.unlock().then(() => {
      engine.stopSounds();
      const t = engine.now + 0.1;
      notes.forEach((n) => engine.pluck(n.midi, t + n.t, { duration: 0.9 }));
    });
  };
  const save = async (): Promise<void> => {
    if (!take?.length) return;
    await addRiff({ ts: Date.now(), name: `Riff ${riffs.length + 1}`, bpm: 90, notes: take });
    setTake(null);
  };
  return (
    <div className="riffs">
      <section className="recorder">
        <button className={`record ${recording ? 'on' : ''}`} aria-pressed={recording} onClick={() => { if (!recording) { setTake([]); engine.listenNow(); } setRecording(!recording); }}>
          <Icon name={recording ? 'stop' : 'mic'} size={44} fill={recording} />
        </button>
        <p>{recording ? (take?.length ? `${take.length} notes captées` : 'Joue : la première note lance la prise') : take?.length ? 'Prise terminée' : 'Enregistre une idée, note par note'}</p>
        {take && take.length > 0 && <Roll notes={take} />}
        {take && take.length > 0 && !recording && (
          <div className="controls">
            <button onClick={() => play(take)}><Icon name="play" fill /> Réécouter</button>
            <button className="primary" onClick={() => void save()}>Garder</button>
            <button onClick={() => setTake(null)}>Jeter</button>
          </div>
        )}
      </section>
      {riffs.length === 0 ? <p className="note">Tes riffs gardés apparaîtront ici. Seules les notes sont retenues, jamais le son du micro.</p> : (
        <ul className="songs">
          {[...riffs].reverse().map((r) => (
            <li key={r.id}>
              <div><strong>{r.name}</strong><span>{r.notes.slice(0, 12).map((n) => noteName(n.midi, settings.notation)).join(' ')}{r.notes.length > 12 ? '…' : ''}</span></div>
              <button onClick={() => play(r.notes)}><Icon name="play" fill size={22} /> Écouter</button>
              <button aria-label={`Supprimer ${r.name}`} onClick={() => { if (confirm(`Supprimer « ${r.name} » ?`)) void deleteRiff(r.id!); }}><Icon name="trash" size={22} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Roll({ notes }: { notes: Riff['notes'] }) {
  const lo = Math.min(...notes.map((n) => n.midi)) - 1, hi = Math.max(...notes.map((n) => n.midi)) + 1, end = notes[notes.length - 1]!.t + 0.6;
  return (
    <svg className="roll" viewBox="0 0 1000 160" preserveAspectRatio="none" role="img" aria-label={notes.map((n) => fullName(n.midi)).join(', ')}>
      {notes.map((n, i) => {
        const x = (n.t / end) * 1000, next = notes[i + 1]?.t ?? end;
        return <rect key={i} x={x} y={150 - ((n.midi - lo) / (hi - lo)) * 140} width={Math.max(8, ((next - n.t) / end) * 1000 - 5)} height={12} rx={5} fill="#ffb02e" />;
      })}
    </svg>
  );
}

function Explore() {
  const { settings } = useData();
  const [picked, setPicked] = useState<Position | null>(null);
  return (
    <div className="activity">
      <div className="prompt"><strong>{picked ? fullName(midiAt(picked), settings.notation) : 'Touche une case'}</strong></div>
      <Fretboard frets={12} notation={settings.notation} markers={picked ? [{ ...picked, tone: 'lit' }] : []} ringing={picked?.string ?? null}
        onPick={(p) => { setPicked(p); void engine.unlock().then(() => engine.pluck(midiAt(p))); }} />
    </div>
  );
}
