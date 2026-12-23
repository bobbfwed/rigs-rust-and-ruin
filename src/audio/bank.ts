// The finished sounds. Made once, in a worker; without one, in small portions between the pictures.

import { RATE } from './dsp';
import { SOUNDS, bake, bakeOrder } from './sounds';

export class Bank {
  private readonly takes: (AudioBuffer | undefined)[][] = SOUNDS.map(() => []);
  private readonly last = new Uint8Array(SOUNDS.length);
  private worker: Worker | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private started = false;
  /** Fulfilled once every sound is there. */
  readonly ready: Promise<void>;
  private done: () => void = () => undefined;

  constructor() { this.ready = new Promise((r) => { this.done = r; }); }

  start(): void {
    if (this.started) return;
    this.started = true;
    try {
      this.worker = new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ sound: number; take: number; samples: Float32Array<ArrayBuffer> } | null>): void => {
        if (e.data) this.put(e.data.sound, e.data.take, e.data.samples);
        else { this.worker?.terminate(); this.worker = null; this.done(); }
      };
      this.worker.onerror = (): void => { this.worker?.terminate(); this.worker = null; this.portions(); };
    } catch { this.portions(); }
  }

  private portions(): void {
    const jobs = bakeOrder().filter((j) => !this.takes[j.sound]![j.take]);
    const next = (): void => {
      const j = jobs.shift();
      if (!j) { this.done(); return; }
      this.put(j.sound, j.take, bake(j.sound, j.take));
      this.timer = setTimeout(next, 25);
    };
    this.timer = setTimeout(next, 25);
  }

  private put(sound: number, take: number, samples: Float32Array<ArrayBuffer>): void {
    const b = new AudioBuffer({ length: samples.length, sampleRate: RATE, numberOfChannels: 1 });
    b.copyToChannel(samples, 0);
    this.takes[sound]![take] = b;
  }

  /** One of the takes, never the same twice in a row; undefined while it is not made yet. */
  pick(sound: number): AudioBuffer | undefined {
    const list = this.takes[sound]!;
    const n = list.length;
    if (n === 0) return undefined;
    const i = n === 1 ? 0 : (this.last[sound]! + 1 + Math.floor(Math.random() * (n - 1))) % n;
    this.last[sound] = i;
    return list[i];
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    clearTimeout(this.timer);
  }
}
