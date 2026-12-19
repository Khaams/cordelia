import { useCallback, useEffect, useState } from 'react';
import { measureRoundTrip } from '../audio/calibrate.ts';
import { engine } from '../audio/engine.ts';
import { saveSettings, useData } from '../data/store.ts';
import { noteName } from '../music/theory.ts';
import { Icon } from '../ui/Icon.tsx';
import { RoomCheck } from '../ui/RoomCheck.tsx';
import { isIpad, isStandalone, useEngine, useObservation, useRaf, useWakeLock } from '../ui/hooks.ts';

interface Check { name: string; value: string; ok: boolean | null }

/** Tout est mesuré sur l'appareil au moment de l'affichage : rien n'est supposé. */
export function Diagnostic({ onClose }: { onClose: () => void }) {
  const { settings } = useData();
  const { mic, detail } = useEngine();
  const wake = useWakeLock(true);
  const [storage, setStorage] = useState<{ persisted: boolean; usage: number } | null>(null);
  const [offline, setOffline] = useState<'actif' | 'absent' | null>(null);
  const [live, setLive] = useState({ db: -90, gate: -60, cpu: 0, note: '', rate: 0, voice: 0, other: 0 });
  const [room, setRoom] = useState<string[]>([]);
  const [seen, setSeen] = useState({ valid: 0, uncertain: 0, contaminated: 0, 'non-instrumental': 0, silence: 0 });
  const onRoom = useCallback((lines: string[]) => setRoom(lines), []);
  useObservation((e) => { const v = e.observation?.validity ?? 'valid'; setSeen((s) => ({ ...s, [v]: s[v] + 1 })); });
  const [calibration, setCalibration] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void (async () => {
      const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
      const usage = (await navigator.storage?.estimate?.().catch(() => undefined))?.usage ?? 0;
      setStorage({ persisted, usage });
      const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
      setOffline(registration?.active ? 'actif' : 'absent');
    })();
  }, []);
  useEffect(() => {
    let n = 0, t = performance.now();
    return engine.onFrame(() => {
      if (++n < 50) return;
      const now = performance.now(), rate = 50000 / (now - t);
      setLive((l) => ({ ...l, rate }));
      n = 0;
      t = now;
    });
  }, []);
  useRaf((t) => {
    if (Math.floor(t / 120) === Math.floor((t - 17) / 120)) return;
    const { frame, cpuMs, ambience } = engine.latest;
    if (frame) setLive((l) => ({ ...l, db: frame.db, gate: frame.gateDb, cpu: cpuMs, voice: ambience.voice, other: ambience.other, note: frame.clarity > 0.9 && frame.db > frame.gateDb ? noteName(frame.midi, settings.notation) : '' }));
  });

  const ctx = engine.context;
  const checks: Check[] = [
    { name: 'Connexion sécurisée (HTTPS)', value: window.isSecureContext ? 'oui' : 'non : micro impossible', ok: window.isSecureContext },
    { name: 'Installée sur l’écran d’accueil', value: isStandalone() ? 'oui' : 'non, ouverte dans le navigateur', ok: isStandalone() },
    { name: 'Mode hors connexion', value: offline ?? 'lecture…', ok: offline === null ? null : offline === 'actif' },
    { name: 'Stockage durable', value: storage ? `${storage.persisted ? 'accordé' : 'non accordé'}, ${(storage.usage / 1e6).toFixed(1)} Mo utilisés` : 'lecture…', ok: storage?.persisted ?? null },
    { name: 'Écran maintenu allumé', value: { unsupported: 'non pris en charge', off: 'inactif', on: 'actif', refused: 'refusé par l’appareil' }[wake], ok: wake === 'on' },
    { name: 'Micro', value: mic === 'on' ? 'ouvert' : mic === 'off' ? 'fermé' : `${mic}${detail ? `, ${detail}` : ''}`, ok: mic === 'on' ? true : mic === 'off' ? null : false },
    { name: 'Moteur audio', value: ctx ? `${ctx.state}, ${ctx.sampleRate} Hz` : 'pas encore démarré', ok: ctx ? ctx.state === 'running' : null },
    { name: 'Latence de sortie annoncée', value: ctx ? `${Math.round(engine.outputLatency * 1000)} ms` : '–', ok: null },
    { name: 'Analyse', value: live.rate ? `${live.rate.toFixed(0)} trames/s, ${live.cpu.toFixed(2)} ms par bloc` : 'micro fermé', ok: live.rate ? live.rate > 60 && live.cpu < 5 : null },
    { name: 'Aller-retour mesuré', value: settings.roundTrip === null ? 'non calibré' : `${Math.round(settings.roundTrip * 1000)} ms`, ok: settings.roundTrip === null ? null : true },
  ];
  const copy = async (): Promise<void> => {
    const text = [
      `Cordelia ${__APP_VERSION__}, ${new Date().toLocaleString('fr')}`,
      navigator.userAgent,
      `iPad : ${isIpad() ? 'oui' : 'non'}, écran ${window.innerWidth} x ${window.innerHeight} @${window.devicePixelRatio}`,
      ...checks.map((c) => `${c.ok === null ? '[ ? ]' : c.ok ? '[ ok ]' : '[ !! ]'} ${c.name} : ${c.value}`),
      `Écoute : ${settings.sensitivity}. Depuis l’ouverture : ${Object.entries(seen).map(([k, n]) => `${k} ${n}`).join(', ')}`,
      ...(room.length ? ['--- écoute selon la pièce ---', ...room] : []),
      '--- journal ---',
      ...engine.log,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };

  const calibrate = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await measureRoundTrip((n, total) => setCalibration(`Clic ${n} sur ${total}…`));
      if (r.reliable) {
        await saveSettings({ roundTrip: r.roundTrip });
        setCalibration(`Aller-retour de ${Math.round(r.roundTrip * 1000)} ms (dispersion ${Math.round(r.spread * 1000)} ms, ${r.matched} clics retrouvés). Enregistré.`);
      } else setCalibration(`Mesure non fiable : ${r.matched} clics retrouvés sur 10. Monte le volume, débranche le casque, fais le silence, puis recommence.`);
    } catch (e) {
      setCalibration(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  const at = (db: number): number => Math.max(0, Math.min(1, (db + 80) / 80));
  return (
    <div className="runner" role="dialog" aria-label="Diagnostic">
      <header className="runner-head">
        <button className="round" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button>
        <span>Diagnostic de cet appareil</span>
        <small>v{__APP_VERSION__}</small>
      </header>
      <div className="diagnostic">
        <ul className="checks">
          {checks.map((c) => <li key={c.name} className={c.ok === null ? '' : c.ok ? 'good' : 'bad'}><i aria-hidden="true">{c.ok === null ? '?' : c.ok ? '✓' : '!'}</i><span>{c.name}</span><b>{c.value}</b></li>)}
        </ul>
        <section>
          <h2>Micro en direct</h2>
          {mic === 'on' ? (
            <>
              <div className="level"><i style={{ transform: `scaleX(${at(live.db)})` }} /><em style={{ left: `${at(live.gate) * 100}%` }} /></div>
              <p className="goal">{live.db.toFixed(0)} dB, seuil {live.gate.toFixed(0)} dB, note : {live.note || 'aucune'}. Voix à côté : {Math.round(live.voice * 100)} sur 100, autre son : {Math.round(live.other * 100)} sur 100.</p>
              <p className="goal">Depuis l’ouverture : {seen.valid} notes de guitare, {seen.uncertain + seen.contaminated} douteuses, {seen['non-instrumental']} sons écartés.</p>
            </>
          ) : <button className="primary" onClick={() => void engine.startMic()}>Activer le micro</button>}
        </section>
        <section>
          <h2>Régler l’écoute selon la pièce</h2>
          <p className="goal">Facultatif. Mesure le bruit ambiant et quelques notes de ta guitare, puis conseille un niveau d’exigence. Aucun son n’est enregistré.</p>
          <RoomCheck onReport={onRoom} />
        </section>
        <section>
          <h2>Calibrer la latence</h2>
          <p className="goal">L’appareil émet dix clics et les réécoute. Volume à mi-hauteur, sans casque, dans une pièce calme. Nécessaire pour savoir si tu joues en avance ou en retard.</p>
          <div className="controls"><button disabled={busy} onClick={() => void calibrate()}>{busy ? 'Mesure en cours…' : 'Lancer la mesure'}</button></div>
          {calibration && <p className="note" role="status">{calibration}</p>}
        </section>
        <section>
          <h2>Rapport</h2>
          <div className="controls"><button onClick={() => void copy()}>{copied ? 'Copié' : 'Copier le rapport'}</button></div>
          <pre>{engine.log.slice(-12).join('\n') || 'Journal vide.'}</pre>
        </section>
      </div>
    </div>
  );
}
