import { Icon } from '../ui/Icon.tsx';
import { isIpad, isStandalone } from '../ui/hooks.ts';

/** Sur iPad, l'application installée a son propre stockage : mieux vaut installer avant de commencer. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const install = !isStandalone();
  return (
    <div className="welcome">
      <div className="strings" aria-hidden="true">{[6, 5, 4, 3, 2, 1].map((n) => <i key={n} />)}</div>
      <h1>Cordelia</h1>
      <p className="goal">Huit semaines pour apprivoiser la guitare. L’iPad t’écoute jouer et te répond.</p>
      {install && (
        <div className="install">
          <h2>D’abord, installe l’application</h2>
          {isIpad() ? (
            <ol className="steps">
              <li>Touche <Icon name="share" size={24} /> <b>Partager</b> dans la barre de Safari.</li>
              <li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li>
              <li>Ouvre Cordelia depuis sa nouvelle icône.</li>
            </ol>
          ) : <p>Sur iPad, ouvre cette adresse dans Safari, puis touche Partager et Sur l’écran d’accueil.</p>}
          <p className="note">L’application installée marche sans connexion et garde sa propre progression, séparée de celle de Safari.</p>
        </div>
      )}
      <button className={install ? 'big' : 'primary big'} onClick={onDone}>{install ? 'Continuer dans le navigateur' : 'Commencer'}</button>
    </div>
  );
}
