// A fixed number of short-lived things, stored as columns of numbers. Nothing is created while the
// game runs: a new one takes a free row, or pushes out the oldest if all are taken.

export class Pool<K extends string> {
  readonly size: number;
  /** Rows 0 to n - 1 are in use, in no particular order. */
  n = 0;
  readonly col: Record<K, Float32Array>;
  /** Seconds a row has lived, and will live in all. */
  readonly age: Float32Array;
  readonly life: Float32Array;
  private readonly names: readonly K[];

  constructor(size: number, names: readonly K[]) {
    this.size = size;
    this.names = names;
    this.age = new Float32Array(size);
    this.life = new Float32Array(size);
    this.col = Object.fromEntries(names.map((k) => [k, new Float32Array(size)])) as Record<K, Float32Array>;
  }

  /** A row for a new thing. Its columns still hold old numbers: the caller sets all of them. */
  add(life: number): number {
    let i = this.n;
    if (i < this.size) {
      this.n++;
    } else {
      // Full: the one nearest its end goes.
      i = 0;
      let least = Infinity;
      for (let k = 0; k < this.size; k++) {
        const left = this.life[k]! - this.age[k]!;
        if (left < least) {
          least = left;
          i = k;
        }
      }
    }
    this.age[i] = 0;
    this.life[i] = life;
    return i;
  }

  /** Ages everything and drops what is over. */
  advance(dt: number): void {
    const { age, life } = this;
    for (let i = 0; i < this.n;) {
      age[i] = age[i]! + dt;
      if (age[i]! >= life[i]!) this.drop(i);
      else i++;
    }
  }

  drop(i: number): void {
    const last = --this.n;
    if (i === last) return;
    this.age[i] = this.age[last]!;
    this.life[i] = this.life[last]!;
    for (const k of this.names) {
      const c = this.col[k];
      c[i] = c[last]!;
    }
  }

  clear(): void {
    this.n = 0;
  }
}
