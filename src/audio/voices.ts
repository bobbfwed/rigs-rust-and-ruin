// Who may sound when there are too many: a fixed number of voices, and rules for taking one away.
// Only the bookkeeping; the page's audio nodes are in player.ts.

/** Never more than this many of the same sound at once. */
export const SAME_MOST = 3;
/** Decibels of importance that a sound loses per second: its beginning is what counts. */
const FADES = 14;
/** Decibels that one step of rank is worth. */
export const RANK = 7;

/** How important a sound is: its rank and how loud it arrives. */
export const scoreOf = (rank: number, db: number, gain: number): number => rank * RANK + db + 20 * Math.log10(Math.max(1e-5, gain));

export class Voices {
  readonly sound: Int16Array;
  readonly start: Float64Array;
  readonly end: Float64Array;
  readonly score: Float64Array;
  /** The voice last given out was still in use. */
  stolen = false;

  constructor(readonly count: number) {
    this.sound = new Int16Array(count).fill(-1);
    this.start = new Float64Array(count);
    this.end = new Float64Array(count);
    this.score = new Float64Array(count);
  }

  private worth(i: number, now: number): number {
    return this.score[i]! - FADES * Math.max(0, now - this.start[i]!);
  }

  /** A voice for a sound that lasts until `end`, or -1 if everything that sounds now is more important. */
  take(sound: number, now: number, end: number, score: number): number {
    let free = -1, weakest = -1, low = Infinity, same = 0, sameWeakest = -1, sameLow = Infinity;
    for (let i = 0; i < this.count; i++) {
      if (this.end[i]! <= now) { if (free < 0) free = i; continue; }
      const v = this.worth(i, now);
      if (v < low) { low = v; weakest = i; }
      if (this.sound[i] === sound) { same++; if (v < sameLow) { sameLow = v; sameWeakest = i; } }
    }
    let at = free;
    this.stolen = false;
    if (same >= SAME_MOST) {
      if (sameLow >= score) return -1;
      at = sameWeakest;
      this.stolen = true;
    } else if (free < 0) {
      if (low >= score) return -1;
      at = weakest;
      this.stolen = true;
    }
    this.sound[at] = sound;
    this.start[at] = now;
    this.end[at] = end;
    this.score[at] = score;
    return at;
  }

  active(now: number): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) if (this.end[i]! > now) n++;
    return n;
  }

  /** Time at which the last one falls silent. */
  lastEnd(): number {
    let t = 0;
    for (let i = 0; i < this.count; i++) t = Math.max(t, this.end[i]!);
    return t;
  }

  clear(): void { this.end.fill(0); }
}
