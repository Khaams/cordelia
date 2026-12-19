import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Tuner } from './activities/Tuner.tsx';
import { engine } from './audio/engine.ts';
import { loadData, saveSettings, useData } from './data/store.ts';
import { Diagnostic } from './screens/Diagnostic.tsx';
import { Path } from './screens/Path.tsx';
import { Play } from './screens/Play.tsx';
import { Progress } from './screens/Progress.tsx';
import { Runner, type RunRequest } from './screens/Runner.tsx';
import { Studio } from './screens/Studio.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { Icon, type IconName } from './ui/Icon.tsx';
import { MicGate } from './ui/MicGate.tsx';
import { useHash, useWakeLock } from './ui/hooks.ts';

const TABS: ReadonlyArray<{ id: string; label: string; icon: IconName }> = [
  { id: 'parcours', label: 'Parcours', icon: 'path' },
  { id: 'jeux', label: 'Jeux', icon: 'play' },
  { id: 'accordeur', label: 'Accordeur', icon: 'tuner' },
  { id: 'studio', label: 'Studio', icon: 'studio' },
  { id: 'progres', label: 'Progrès', icon: 'chart' },
];

export function App() {
  const { ready, settings, sessions } = useData();
  const [hash, go] = useHash();
  const [request, setRequest] = useState<{ r: RunRequest; key: number } | null>(null);
  const [diagnostic, setDiagnostic] = useState(false);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();
  const tab = TABS.some((t) => t.id === hash) ? hash : 'parcours';
  const practiced = sessions.length > 0;

  useEffect(() => { void loadData(); }, []);
  useEffect(() => {
    // Demandé dès qu'il y a quelque chose à protéger. Safari l'accorde surtout aux applications installées.
    if (practiced) void navigator.storage?.persist?.().catch(() => false);
  }, [practiced]);
  useEffect(() => { engine.setSensitivity(settings.sensitivity); }, [settings.sensitivity]);
  // Le micro ne reste ouvert que sur les écrans qui s'en servent.
  const usesMic = !!request || diagnostic || tab === 'accordeur' || tab === 'studio';
  useEffect(() => { if (!usesMic && engine.getState().mic !== 'off') engine.stopMic(); }, [usesMic]);

  if (!ready) return <div className="splash" aria-busy="true"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={120} /></div>;
  if (!settings.onboarded) return <Welcome onDone={() => void saveSettings({ onboarded: true })} />;

  const run = (r: RunRequest): void => setRequest({ r, key: Date.now() });
  return (
    <>
      <div className="shell" inert={!!request || diagnostic}>
        <nav className="rail" aria-label="Navigation">
          {TABS.map((t) => (
            <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}><Icon name={t.icon} /><span>{t.label}</span></button>
          ))}
        </nav>
        <main>
          {tab === 'parcours' && <Path onRun={run} />}
          {tab === 'jeux' && <Play onRun={run} />}
          {tab === 'accordeur' && !request && <TunerScreen />}
          {tab === 'studio' && <Studio />}
          {tab === 'progres' && <Progress onDiagnostic={() => setDiagnostic(true)} />}
        </main>
      </div>
      {request && <Runner key={request.key} request={request.r} onClose={() => setRequest(null)} onRun={run} />}
      {diagnostic && <Diagnostic onClose={() => setDiagnostic(false)} />}
      {needRefresh && !request && (
        <div className="toast" role="status"><span>Une nouvelle version est prête.</span><button onClick={() => void updateServiceWorker(true)}>Mettre à jour</button></div>
      )}
    </>
  );
}

function TunerScreen() {
  const { settings } = useData();
  useWakeLock(settings.wakeLock);
  return <div className="screen tuner-screen"><MicGate mode="tuner"><Tuner /></MicGate></div>;
}
