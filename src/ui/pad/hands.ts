// The controller in a battle: the left stick drives and flies like the one on the glass (game/stick.ts), the right one aims, and the buttons do
// what the settings say. Everything ends as the same wishes of the pilot as keys and fingers do.

import type { PadAction, Settings } from '../../settings';
import type { Hold, Pilot } from '../game/pilot';
import { STICK_R, Thumb } from '../game/stick';
import type { PadState } from './state';

const BY = 'pad';
/** The right stick gives a direction from here on. Let go, it springs back through the middle: below this nothing of that counts, and the aim stays. */
const AIMS = 0.6;
/** The aim follows the stick within about this time, which takes out the trembling of a thumb. */
const SMOOTH_MS = 55;
/** The power changes so many per cent a second at first, and so many after a moment: a tap is a small step. */
const SLOW = 22, FAST = 75, GROW_MS = 500;
const HOLDS: readonly (Hold & PadAction)[] = ['fire', 'jump', 'brace', 'leanl', 'leanr'];

/** What the battle does for it, besides the pilot. */
export interface PadDesk { eject(): void; surge(): void; auto(): void; guards(): void; /** The next gun, and after the last one all of them. */ nextGun(): void; /** The controller aims now, and not the mouse. */ aims(): void }

export class PadHands {
  private thumb: Thumb | null = null;
  private powerFor = 0;

  constructor(private readonly pilot: Pilot, private readonly desk: PadDesk) {}

  /** Every frame in which the battle is the player's. `ms`: since the last one. */
  frame(p: PadState, pad: Settings['pad'], ms: number): void {
    const { pilot } = this, core = pilot.mode === 'core';
    if (p.left.x !== 0 || p.left.y !== 0) (this.thumb ??= new Thumb(pilot, BY, 0, 0)).move(p.left.x * STICK_R, p.left.y * STICK_R);
    else if (this.thumb) { this.thumb.up(); this.thumb = null; }
    for (const h of HOLDS) {
      // (A loose Core has no guns: Fire jumps, too, as the space bar does.)
      if (core && h !== 'jump') continue;
      const on = p.anyHeld(pad[h]) || (core && p.anyHeld(pad.fire)) || (h === 'jump' && this.thumb?.lift === true);
      if (on !== pilot.holds(h, BY)) pilot.hold(h, on, BY);
    }
    if (p.anyPressed(pad.eject)) this.desk.eject();
    if (pilot.mode !== 'rig') return;
    this.aim(p, ms);
    this.power((p.anyHeld(pad.more) ? 1 : 0) - (p.anyHeld(pad.less) ? 1 : 0), ms);
    if (p.anyPressed(pad.surge)) this.desk.surge();
    if (p.anyPressed(pad.guards)) this.desk.guards();
    if (p.anyPressed(pad.auto)) this.desk.auto();
    if (p.anyPressed(pad.level)) pilot.level();
    if (p.anyPressed(pad.guns)) this.desk.nextGun();
  }

  /** Something else has the controller now: nothing is held any more. */
  drop(): void {
    this.thumb?.up();
    this.thumb = null;
    this.powerFor = 0;
    for (const h of HOLDS) if (this.pilot.holds(h, BY)) this.pilot.hold(h, false, BY);
  }

  private aim(p: PadState, ms: number): void {
    const { x, y } = p.right;
    if (Math.hypot(x, y) < AIMS) return;
    this.desk.aims();
    const to = ((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360, now = this.pilot.aim, by = ((to - now.angle + 540) % 360) - 180;
    this.pilot.aim = { angle: (now.angle + by * (1 - Math.exp(-ms / SMOOTH_MS)) + 360) % 360, power: now.power };
  }
  private power(side: number, ms: number): void {
    if (side === 0) { this.powerFor = 0; return; }
    this.desk.aims();
    this.powerFor += ms;
    const now = this.pilot.aim, by = (SLOW + (FAST - SLOW) * Math.min(1, this.powerFor / GROW_MS)) * (ms / 1000);
    this.pilot.aim = { angle: now.angle, power: Math.max(10, Math.min(100, now.power + side * by)) };
  }
}
