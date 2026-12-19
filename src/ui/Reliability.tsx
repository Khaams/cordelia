import { useRef, useState } from 'react';
import { FOREIGN } from '../audio/dsp/validator.ts';
import { engine } from '../audio/engine.ts';
import { saveSettings, useData } from '../data/store.ts';
import { useEngine, useRaf } from './hooks.ts';

type State = 'calme' | 'voix' | 'bruit';
/** Durée de gêne avant de proposer une solution (s). */
const PERSISTENT = 12;

/** Pastille discrète : dit si le son ambiant gêne l'écoute. Elle n'interrompt rien et ne conseille que si la gêne dure. */
export function Reliability() {
  const { mic } = useEngine();
  const { settings } = useData();
  const [state, setState] = useState<State>('calme');
  const [advice, setAdvice] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const since = useRef<number | null>(null);
  useRaf((t) => {
    const { voice, other } = engine.latest.ambience, foreign = Math.max(voice, other);
    // Deux seuils pour ne pas clignoter.
    const next: State = foreign >= FOREIGN || (state !== 'calme' && foreign > 0.25) ? (voice >= other ? 'voix' : 'bruit') : 'calme';
    if (next !== state) setState(next);
    if (next === 'calme') since.current = null;
    else since.current ??= t;
    const lasting = since.current !== null && t - since.current > PERSISTENT * 1000;
    if (lasting !== advice) setAdvice(lasting);
  }, mic === 'on');
  if (mic !== 'on' || state === 'calme') return <span className="reliability" role="status" />;
  return (
    <span className="reliability on" role="status">
      <i aria-hidden="true" />
      {state === 'voix' ? 'Voix à côté : ignorée' : 'Bruit à côté : ignoré'}
      {advice && !dismissed && (
        <span className="reliability-advice">
          <span>Le bruit dure. Rien ne t’est compté faux. Rapproche l’iPad de la guitare, ou rejoue une note non reconnue.</span>
          {settings.sensitivity !== 'strict' && <button onClick={() => { void saveSettings({ sensitivity: 'strict' }); setDismissed(true); }}>Écoute stricte</button>}
          <button onClick={() => setDismissed(true)}>Fermer</button>
        </span>
      )}
    </span>
  );
}
