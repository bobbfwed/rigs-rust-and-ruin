// How the health of a Core is told: whole points, but never the same as before a hit.

/** Rounded down, so that the first scratch already takes a point away; a Core that lives has at least one. */
export const corePoints = (core: number): number => (core >= 1 ? 100 : core <= 0 ? 0 : Math.max(1, Math.floor(core * 100 + 1e-9)));

/** Counts the hits a Core takes, for the flash of its bar. Only what can be seen counts: a loss of half a point, together if need be. */
export class CoreHits {
  private last = NaN;
  count = 0;
  /** What it had before the last hit, 0 to 1. */
  was = 0;
  /** A new battle: nothing has been seen yet. */
  reset(): void { this.last = NaN; this.count = 0; }
  /** Every picture. True when it has just been hit. */
  look(now: number): boolean {
    const { last } = this, core = Math.max(0, now);
    // (The first look, or it has been mended.)
    if (Number.isNaN(last) || core > last) { this.last = core; return false; }
    if (core === last || (core > last - 0.005 && core > 0)) return false;
    this.was = last; this.last = core; this.count++;
    return true;
  }
  /** The class that makes the flash; two by turns, so that it begins anew with every hit. */
  get flash(): string { return this.count === 0 ? '' : this.count % 2 ? ' hit-a' : ' hit-b'; }
}
