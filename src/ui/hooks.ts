import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { engine, type EngineState } from '../audio/engine.ts';
import type { NoteEvent } from '../audio/dsp/types.ts';

export const useEngine = (): EngineState => useSyncExternalStore(engine.subscribe, engine.getState);

/** Référence toujours à jour : évite de réabonner micro et animations à chaque rendu. */
export function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  useLayoutEffect(() => { ref.current = value; });
  return ref;
}
/** Vrai en portrait : le manche y est redessiné plus haut pour garder des repères lisibles et touchables. */
const portraitQuery = matchMedia('(orientation: portrait)');
const onPortrait = (f: () => void): (() => void) => {
  portraitQuery.addEventListener('change', f);
  return () => portraitQuery.removeEventListener('change', f);
};
export const usePortrait = (): boolean => useSyncExternalStore(onPortrait, () => portraitQuery.matches);

export function useNote(handler: (e: NoteEvent) => void, active = true, doubtful = false): void {
  const ref = useLatest(handler);
  useEffect(() => (active ? engine.onNote((e) => ref.current(e), doubtful) : undefined), [active, doubtful, ref]);
}
/** Toutes les notes entendues, douteuses comprises. */
export function useObservation(handler: (e: NoteEvent) => void, active = true): void {
  const ref = useLatest(handler);
  useEffect(() => (active ? engine.onObservation((e) => ref.current(e)) : undefined), [active, ref]);
}
export function useRaf(tick: (t: number) => void, active = true): void {
  const ref = useLatest(tick);
  useEffect(() => {
    if (!active) return;
    let id = 0;
    const loop = (t: number): void => { ref.current(t); id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active, ref]);
}

export type WakeState = 'unsupported' | 'off' | 'on' | 'refused';
/** Garde l'écran allumé. Safari relâche le verrou à chaque passage en arrière-plan : on le redemande au retour. */
export function useWakeLock(active: boolean): WakeState {
  const [state, setState] = useState<WakeState>('wakeLock' in navigator ? 'off' : 'unsupported');
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null, cancelled = false;
    const request = async (): Promise<void> => {
      if (document.visibilityState !== 'visible' || cancelled || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) { void lock.release(); return; }
        setState('on');
        lock.addEventListener('release', () => setState('off'));
      } catch { setState('refused'); }
    };
    void request();
    const again = (): void => void request();
    document.addEventListener('visibilitychange', again);
    document.addEventListener('pointerdown', again); // certaines versions exigent un geste
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', again);
      document.removeEventListener('pointerdown', again);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
  return state;
}

/** Canvas net sur écran Retina, redimensionné avec son conteneur (rotation, Split View). */
export function useCanvas(draw: (g: CanvasRenderingContext2D, width: number, height: number, t: number) => void, active = true): (node: HTMLCanvasElement | null) => void {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const size = useRef({ w: 0, h: 0 });
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLCanvasElement | null) => {
    observer.current?.disconnect();
    canvas.current = node;
    if (!node) return;
    observer.current = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry!.contentRect;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      size.current = { w, h };
      node.width = Math.round(w * dpr);
      node.height = Math.round(h * dpr);
    });
    observer.current.observe(node);
  }, []);
  useRaf((t) => {
    const g = canvas.current?.getContext('2d');
    const { w, h } = size.current;
    if (!g || !w || !h) return;
    g.setTransform(g.canvas.width / w, 0, 0, g.canvas.height / h, 0, 0);
    g.clearRect(0, 0, w, h);
    draw(g, w, h, t);
  }, active);
  return ref;
}

export function useHash(): [string, (h: string) => void] {
  const hash = useSyncExternalStore(
    (f) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); },
    () => window.location.hash.slice(1),
  );
  return [hash, (h) => { window.location.hash = h; }];
}

export const isIpad = (): boolean => /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = (): boolean => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
