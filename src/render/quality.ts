// How much is drawn, chosen by how long frames really take.

export interface QualityLevel {
  /** Fires that light the ground and the rigs in one frame, at most. */
  lights: number;
  /** Burning rigs that light the ground, at most. */
  fires: number;
  /** How far that light reaches, in units: it is also drawn on every beam it reaches. */
  fireLight: number;
  /** Share of sparks, smoke and splinters that is made. */
  particles: number;
  /** Highest pixel ratio of the picture. */
  ratio: number;
  /** Mist in front of the ground. */
  mist: boolean;
  /** Side of a light's bitmap in pixels. */
  lightPx: number;
}

export const QUALITY: readonly QualityLevel[] = [
  { lights: 2, fires: 1, fireLight: 90, particles: 0.35, ratio: 1, mist: false, lightPx: 128 },
  { lights: 4, fires: 1, fireLight: 100, particles: 0.65, ratio: 1.5, mist: true, lightPx: 192 },
  { lights: 7, fires: 3, fireLight: 180, particles: 1, ratio: 2, mist: true, lightPx: 256 },
];

const WINDOW = 45;

/** Steps the level down quickly when frames are late, and up again slowly and ever more rarely. */
export class QualityPicker {
  level: number;
  /** Average time between frames and time spent drawing, in milliseconds. */
  frameMs = 0;
  drawMs = 0;
  /** A level chosen by the player; -1 to choose by measurement. */
  fixed = -1;
  private n = 0;
  private sumFrame = 0;
  private sumDraw = 0;
  private calm = 0;
  private wait = 8;
  private settle = 0;

  constructor(level = 2) {
    this.level = level;
  }

  /** The next frames do not count: a map has just been loaded and pictures are still being made. */
  rest(frames = 40): void {
    this.settle = frames;
  }

  /**
   * One frame: the time since the last one, the time spent drawing it, and the time a frame may take.
   * Returns true if the level has just changed.
   */
  sample(frameMs: number, drawMs: number, budgetMs: number): boolean {
    // A pause (hidden page, breakpoint) says nothing about speed.
    if (!(frameMs > 0) || frameMs > 400) return false;
    if (this.settle > 0) {
      this.settle--;
      return false;
    }
    // One long stumble must not decide for a whole window.
    this.sumFrame += Math.min(frameMs, budgetMs * 5);
    this.sumDraw += drawMs;
    if (++this.n < WINDOW) return false;
    this.frameMs = this.sumFrame / this.n;
    this.drawMs = this.sumDraw / this.n;
    this.n = 0;
    this.sumFrame = 0;
    this.sumDraw = 0;
    if (this.fixed >= 0) {
      const changed = this.level !== this.fixed;
      this.level = this.fixed;
      return changed;
    }
    if (this.frameMs > budgetMs * 1.3 || this.drawMs > budgetMs * 0.75) {
      this.calm = 0;
      if (this.level === 0) return false;
      this.level--;
      // Every step down makes the next step up wait twice as long, so it does not swing to and fro.
      this.wait = Math.min(120, this.wait * 2);
      return true;
    }
    if (this.drawMs < budgetMs * 0.35 && this.frameMs < budgetMs * 1.12) this.calm++;
    else this.calm = 0;
    if (this.calm >= this.wait && this.level < QUALITY.length - 1) {
      this.calm = 0;
      this.level++;
      return true;
    }
    return false;
  }
}

/** Lets through only as many frames as wanted. Used as a gate in front of drawing. */
export class FrameGate {
  /** Frames per second at most; 0 for as many as the screen shows. */
  cap = 0;
  private next = 0;

  due(now: number): boolean {
    if (this.cap <= 0) return true;
    const step = 1000 / this.cap;
    // A screen's frames come a little early or late: half a millisecond must not cost a whole frame.
    if (now < this.next - 2) return false;
    this.next = now - this.next > step * 2 ? now + step : this.next + step;
    return true;
  }
}
