import { useEffect, useState, type ReactNode } from 'react';
import { engine } from '../audio/engine.ts';
import type { AnalysisMode } from '../audio/dsp/pipeline.ts';
import { Icon } from './Icon.tsx';
import { isIpad, isStandalone, useEngine } from './hooks.ts';

/**
 * Ouvre le micro sur un geste, explique les refus et couvre l'écran en cas d'interruption.
 * Une fois le micro ouvert, les enfants restent montés : une interruption ne fait rien perdre.
 */
export function MicGate({ children, mode = 'play' }: { children: ReactNode; mode?: AnalysisMode }) {
  const { mic, detail, silentInput } = useEngine();
  const [opened, setOpened] = useState(mic === 'on');
  if (mic === 'on' && !opened) setOpened(true);
  useEffect(() => { engine.setMode(mode); return () => engine.setMode('play'); }, [mode]);

  if (!opened) {
    return (
      <div className="gate">
        <div className={`gate-mic ${mic === 'starting' ? 'busy' : ''}`}><Icon name="mic" size={72} /></div>
        {mic === 'denied' ? <Denied /> : (
          <>
            <h2>{mic === 'unavailable' ? 'Micro introuvable' : mic === 'error' ? 'Le micro n’a pas démarré' : 'Cordelia écoute ta guitare'}</h2>
            <p>{mic === 'unavailable' || mic === 'error' ? `Cause : ${detail}.` : 'Le son est analysé sur cet appareil, en direct. Rien n’est enregistré ni envoyé.'}</p>
          </>
        )}
        <button className="primary big" disabled={mic === 'starting'} onClick={() => void engine.startMic()}>
          {mic === 'starting' ? 'Ouverture du micro…' : mic === 'off' || mic === 'interrupted' ? 'Activer le micro' : 'Réessayer'}
        </button>
      </div>
    );
  }
  return (
    <>
      {children}
      {silentInput && mic === 'on' && (
        <div className="toast warn" role="status">
          <span>Le micro est ouvert mais ne capte rien. Vérifie qu’une autre application ne l’utilise pas.</span>
          <button onClick={() => void engine.recover()}>Relancer</button>
        </div>
      )}
      {mic !== 'on' && (
        <button className="interruption" onClick={() => void engine.recover()} disabled={mic === 'starting'}>
          <Icon name={mic === 'starting' ? 'replay' : 'mic'} size={72} />
          <strong>{mic === 'starting' ? 'Reprise…' : 'Touche l’écran pour reprendre'}</strong>
          {mic !== 'starting' && <span>L’audio a été interrompu{detail ? ` : ${detail}` : ''}. Ta progression est intacte.</span>}
        </button>
      )}
    </>
  );
}

function Denied() {
  return (
    <>
      <h2>Le micro est bloqué</h2>
      {isIpad() ? (
        <ol className="steps">
          <li>Ouvre <b>Réglages</b> sur l’iPad, puis <b>Apps</b> › <b>Safari</b> › <b>Micro</b>.</li>
          <li>Choisis <b>Demander</b> ou <b>Autoriser</b>.</li>
          <li>{isStandalone() ? 'Ferme complètement Cordelia, puis rouvre-la.' : 'Recharge cette page.'}</li>
        </ol>
      ) : <p>Autorise le micro pour ce site dans les réglages du navigateur, puis réessaie.</p>}
    </>
  );
}
