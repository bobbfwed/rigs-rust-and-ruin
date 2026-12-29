// Whether an event of a tick says that a rig's own shield has swallowed a shell, or its flak has shot one down.

import { EV, EV_STRIDE } from '../../sim/physics';
import type { World } from '../../sim/physics';

export function stops(w: World, n: number, rig: number): boolean {
  const ev = w.events, o = n * EV_STRIDE;
  if (rig < 0) return false;
  if (ev[o] === EV.FLAK) return ev[o + 3] === rig;
  if (ev[o] !== EV.SHIELD || w.dRig[ev[o + 3]!] !== rig) return false;
  // (A shield also holds off the blast of what goes off beside it: that shell was not stopped.)
  for (let i = 0; i < w.nev; i++) {
    const e = i * EV_STRIDE, r = ev[e + 3]!, dx = ev[e + 1]! - ev[o + 1]!, dy = ev[e + 2]! - ev[o + 2]!;
    if (ev[e] === EV.EXPLOSION && r > 0 && dx * dx + dy * dy < (r + 12) * (r + 12)) return false;
  }
  return true;
}
