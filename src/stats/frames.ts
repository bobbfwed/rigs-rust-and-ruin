// How evenly the pictures of a battle come: a count of the times between two of them, in steps of 2 ms, so that it costs next to nothing and never grows.

const STEP = 2, BINS = 128;
/** A gap this long is a stall that a player notices. Longer than GONE the page was asleep. */
export const STALL_MS = 500, GONE_MS = 8000;
/** Fewer pictures say nothing. */
export const FRAMES_LEAST = 300;

export interface Speed { /** Milliseconds between two pictures: the middle one, and the one that only 5 % are slower than. */ ms: number; slow: number; stalls: number }

export class FrameTimes {
  private readonly bins = new Uint32Array(BINS);
  private n = 0;
  private stalls = 0;
  add(ms: number): void {
    if (!(ms > 0) || ms > GONE_MS) return;
    if (ms >= STALL_MS) this.stalls++;
    this.bins[Math.min(BINS - 1, Math.floor(ms / STEP))]!++;
    this.n++;
  }
  read(): Speed | null { return this.n < FRAMES_LEAST ? null : { ms: this.at(0.5), slow: this.at(0.95), stalls: this.stalls }; }
  clear(): void { this.bins.fill(0); this.n = this.stalls = 0; }
  private at(share: number): number {
    let left = this.n * share;
    for (let i = 0; i < BINS; i++) { left -= this.bins[i]!; if (left < 0) return i * STEP + STEP / 2; }
    return BINS * STEP;
  }
}
