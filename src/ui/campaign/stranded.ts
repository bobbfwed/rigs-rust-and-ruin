// Whether a try has no future: the rig has lost its last gun where something has to be destroyed, or it lies or hangs there
// and does not come away. The page then lights up "Again". It never ends the try: somebody may still ram, or come free.

import { PLAYER } from '../../sim/index';
import type { Combat } from '../../sim/index';
import { rigTilt } from '../../sim/physics';
import { hasGun, surgeReady } from '../game/pilot';
import { isWeapon } from '../game/timelineMath';

/** It has not moved if its Core stayed within this distance for so many ticks. */
const FAR = 16, STILL = 270;
/** Of those ticks it tried to get away for so many at least; a rig that lies need not try. */
const TRIED = 150;
/** Leaning more than this it lies. */
const LIES = 55;

export class Stranded {
  private x = 0;
  private y = 0;
  private since = -1;
  private last = -1;
  private tried = 0;

  /** Every frame. `trying`: the player wants it to move just now. */
  look(c: Combat, trying: boolean): boolean {
    const m = c.mission, w = c.world, r = c.rigOf[PLAYER] ?? -1;
    if (!m || r < 0 || m.endAt >= 0 || w.rigAlive[r] === 0 || w.rigOut[r] !== 0) { this.since = -1; return false; }
    if (this.since < 0 || c.tick < this.last) { this.since = -1; this.last = c.tick; this.tried = 0; }
    const j = w.rigCore[r]!, x = w.jx[j]!, y = w.jy[j]!;
    if (this.since < 0 || Math.abs(x - this.x) > FAR || Math.abs(y - this.y) > FAR) { this.x = x; this.y = y; this.since = c.tick; this.tried = 0; }
    if (trying) this.tried += c.tick - this.last;
    this.last = c.tick;
    const { goal } = m.def;
    if (goal.t === 'destroy' && gunless(c)) return true;
    // (Who only has to hold out may lie as they please.)
    if (goal.t === 'survive' || c.tick - this.since < STILL) return false;
    const tilt = rigTilt(w, r);
    return tilt > LIES || tilt < -LIES || this.tried >= TRIED;
  }
}

/** It came with guns, none is left, nor the Core's own beam, and no shell of its own is still in the air. */
export function gunless(c: Combat): boolean {
  const w = c.world, r = c.rigOf[PLAYER] ?? -1, { parts } = c.rigs[PLAYER]!;
  let had = false;
  for (let i = 0; i < parts.length; i++) {
    if (!isWeapon(parts[i]!.kind)) continue;
    if (hasGun(c, PLAYER, parts[i]!.at)) return false;
    had = true;
  }
  if (had && surgeReady(c, PLAYER)) return false;
  for (let i = 0; had && i < w.ns; i++) if (w.shLive[i] !== 0 && w.shOwner[i] === r) return false;
  return had;
}
