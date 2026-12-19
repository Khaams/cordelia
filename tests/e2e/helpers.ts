import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    guitar: {
      play: (midi: number, o?: { delay?: number; cents?: number; duration?: number }) => void;
      sequence: (notes: Array<{ midi: number; at: number }>) => void;
      endTrack: () => void;
      opened: number;
    };
  }
}

/**
 * Guitare virtuelle branchée à la place du micro physique : `getUserMedia` renvoie un flux audio réel,
 * alimenté par des cordes synthétiques. Tout ce qui suit (AudioWorklet, Worker, détection, exercices)
 * est le code de production, sans aucune modification. Seule la capsule du micro n'est pas testée.
 */
export async function plugGuitar(page: Page, o: { loopbackMs?: number; deny?: boolean } = {}): Promise<void> {
  await page.addInitScript(({ loopbackMs, deny }) => {
    if (typeof AudioContext === 'undefined' || !navigator.mediaDevices) return;
    let ctx: AudioContext | null = null, bus: MediaStreamAudioDestinationNode | null = null, stream: MediaStream | null = null;
    const Native = window.AudioContext;
    let speaker: AudioNode | null = null, tapped: MediaStreamAudioDestinationNode | null = null;
    if (loopbackMs) {
      // Air entre haut-parleur et micro : tout ce que l'application émet revient au micro, retardé et atténué.
      const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
      AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
        if (a[0] === this.context.destination && speaker?.context !== this.context) {
          const d = this.context.createDelay(1), g = this.context.createGain();
          d.delayTime.value = loopbackMs / 1000;
          g.gain.value = 0.25;
          tapped = (this.context as AudioContext).createMediaStreamDestination();
          connect.call(d, g);
          connect.call(g, tapped);
          speaker = d;
        }
        if (a[0] === this.context.destination && speaker) connect.call(this, speaker);
        return connect.apply(this, a);
      } as typeof AudioNode.prototype.connect;
    }
    const open = (): void => {
      if (ctx) return;
      ctx = new Native();
      bus = ctx.createMediaStreamDestination();
      const quiet = ctx.createBufferSource(), b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * 0.0004; // souffle de pièce
      quiet.buffer = b;
      quiet.loop = true;
      quiet.connect(bus);
      quiet.start();
      void ctx.resume();
    };
    const note = (midi: number, at: number, cents = 0, duration = 0.9): void => {
      const c = ctx!, f = 440 * 2 ** ((midi - 69 + cents / 100) / 12);
      const env = c.createGain();
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(0.22, at + 0.002);
      env.gain.exponentialRampToValueAtTime(0.012, at + duration);
      env.gain.linearRampToValueAtTime(0, at + duration + 0.03);
      env.connect(bus!);
      for (let h = 1; h <= 8 && h * f < 12000; h++) {
        const osc = c.createOscillator(), g = c.createGain();
        osc.frequency.value = h * f * Math.sqrt(1 + 0.00005 * h * h);
        g.gain.setValueAtTime((Math.abs(Math.sin(Math.PI * h * 0.18)) / h) * (h === 1 ? 0.6 : 1), at);
        g.gain.exponentialRampToValueAtTime(0.0005, at + duration * (1.4 / Math.sqrt(h)));
        osc.connect(g).connect(env);
        osc.start(at);
        osc.stop(at + duration + 0.05);
      }
    };
    window.guitar = {
      opened: 0,
      play: (midi, p = {}) => note(midi, ctx!.currentTime + 0.02 + (p.delay ?? 0), p.cents, p.duration),
      sequence: (notes) => { const t = ctx!.currentTime; notes.forEach((n) => note(n.midi, t + n.at, 0, 0.35)); },
      endTrack: () => { const t = stream!.getAudioTracks()[0]!; t.stop(); t.dispatchEvent(new Event('ended')); },
    };
    navigator.mediaDevices.getUserMedia = async () => {
      if (deny) throw new DOMException('refus', 'NotAllowedError');
      window.guitar.opened++;
      if (tapped) return (stream = tapped.stream);
      open();
      stream = new MediaStream([bus!.stream.getAudioTracks()[0]!.clone()]);
      return stream;
    };
  }, { loopbackMs: o.loopbackMs ?? 0, deny: o.deny ?? false });
}

export async function enter(page: Page, hash = ''): Promise<void> {
  await page.goto(`./${hash ? `#${hash}` : ''}`);
  const skip = page.getByRole('button', { name: /Continuer dans le navigateur|^Commencer$/ });
  await skip.click();
  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible();
}

const CLASSES: Record<string, number> = { Do: 0, 'Do♯': 1, Ré: 2, 'Ré♯': 3, Mi: 4, Fa: 5, 'Fa♯': 6, Sol: 7, 'Sol♯': 8, La: 9, 'La♯': 10, Si: 11 };
const OPEN: Record<string, number> = { '1re': 64, '2e': 59, '3e': 55, '4e': 50, '5e': 45, '6e': 40 };
/** Note demandée à l'écran -> numéro MIDI, pour les cases 0 à 8 de la corde annoncée. */
export function promptToMidi(name: string, where: string): number {
  const open = OPEN[/^(1re|[2-6]e)/.exec(where)![1]!]!, pc = CLASSES[name]!;
  for (let f = 0; f < 12; f++) if ((open + f) % 12 === pc) return open + f;
  throw new Error(`${name} ${where}`);
}
export const hasWebAudio = (page: Page): Promise<boolean> => page.evaluate(() => typeof AudioContext !== 'undefined' && !!navigator.mediaDevices);
