// The playhead of the timeline: which moment of the planned battle the picture shows, and how fast it runs.

import { ROUND_TICKS } from './timelineMath';

export const SPEEDS = [1, 2, 4] as const;
const KEY = 'rrr.speed';

export class Playhead {
  /** The tick shown; 0 is the building view. */
  at = 0;
  playing = false;
  speed: number;
  private part = 0;

  constructor() {
    let s = 1;
    try { s = Number(localStorage.getItem(KEY)) || 1; } catch { /* no storage */ }
    this.speed = (SPEEDS as readonly number[]).includes(s) ? s : 1;
  }

  get shown(): boolean { return this.at > 0 || this.playing; }

  /** From where it stands; from the start again if it stands at the end. */
  play(end = ROUND_TICKS): void { if (this.at >= end - 1) this.at = 0; this.playing = true; this.part = 0; }
  pause(): void { this.playing = false; }
  toStart(): void { this.at = 0; this.playing = false; }
  /** Dragged there by hand: it stops. */
  put(tick: number): void { this.playing = false; this.at = Math.max(0, Math.min(ROUND_TICKS, Math.round(tick))); }

  faster(): void {
    this.speed = SPEEDS[(SPEEDS.indexOf(this.speed as 1) + 1) % SPEEDS.length]!;
    try { localStorage.setItem(KEY, String(this.speed)); } catch { /* fine */ }
  }

  /**
   * The ticks to show now, after `dt` seconds; each is passed through once. `known`: as far as the run has come,
   * where it waits; `end`: whether the run ends there, where it stops.
   */
  advance(dt: number, known: number, end: boolean): number {
    if (!this.playing) return 0;
    this.part += Math.min(0.1, dt) * 60 * this.speed;
    let n = Math.floor(this.part);
    this.part -= n;
    n = Math.min(n, Math.max(0, known - this.at));
    this.at += n;
    if (end && this.at >= known) this.playing = false;
    return n;
  }
}
