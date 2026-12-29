// What the player at this screen may see of a battle. The physics know every rig; the picture, the camera and
// the sound ask here first. A rig is seen as the rules say (sight.ts). A shell, an explosion or a splinter is
// seen near the own rig or near a rig that is seen, and what the player's own shells do is always seen: they
// know where they shot. Everything else is dark; only its direction is known, as from a noise.

import { GLOW_SIGHT, SEE_ALL_ROUND } from '../sim/constants';
import type { Combat } from '../sim/combat';
import { EV, EV_STRIDE } from '../sim/physics';
import type { World } from '../sim/physics';
import { missionOf } from '../sim/missions/index';
import { near, noise, seesNow } from '../sim/sight';
import { allied } from '../sim/teams';
import type { Heard } from '../sim/types';

/** This far around the Core of a rig that is seen everything is seen: as far as its flak reaches, and a little more. */
const AROUND = 320;
/** This near to an own shell something was done by it. */
const MINE = 90;

export class Eyes {
  /** Nothing is hidden: a rehearsal, somebody who is out or only watches, the last rounds. */
  all = true;
  /** By index of the rig in the world: 1 if it is in the dark. */
  readonly hidden: Uint8Array;

  private w: World | null = null;
  private me = -1;
  /** Where the own Core is; for the direction of noises. */
  private x = 0;
  private y = 0;
  /** Who looks: the own rig and those of the team, each with its place and how far it sees (x, y, range ...). */
  private readonly looks = new Float64Array(32 * 3);
  private n = 0;
  /** By place in the physics' list of shells: the number of the shell seen there, plus 1. */
  private seen = new Int32Array(0);

  constructor(hidden: Uint8Array = new Uint8Array(32)) { this.hidden = hidden; }

  /** Everything can be seen until the next `look`. */
  open(): void {
    this.all = true;
    this.w = null;
    this.me = -1;
    this.hidden.fill(0);
    this.seen.fill(0);
  }

  /** After every tick, and before anything of it is shown. `viewer`: the seat at this screen, -1 for none. */
  look(c: Combat, viewer: number): void {
    const w = c.world, me = c.rigOf[viewer] ?? -1;
    if (w !== this.w) { this.open(); this.w = w; }
    this.me = me;
    this.n = 0;
    for (let s = 0; s < c.rigOf.length; s++) {
      const r = c.rigOf[s]!;
      if (viewer < 0 || r < 0 || w.rigAlive[r] === 0 || !allied(c.before, viewer, s)) continue;
      const j = w.rigCore[r]!, o = this.n++ * 3;
      this.looks[o] = w.jx[j]!; this.looks[o + 1] = w.jy[j]!; this.looks[o + 2] = c.range[s]!;
    }
    // (Somebody who is out goes on seeing what the team sees; without anybody left in it, everything.)
    const def = missionOf(c.before);
    this.all = this.n === 0 || (def ? !def.dark : c.before.over || c.before.round >= SEE_ALL_ROUND);
    for (let r = 0; r < w.nr; r++) this.hidden[r] = seesNow(c, viewer, w.rigSeat[r]!) ? 0 : 1;
    if (this.all) return;
    const core = me >= 0 ? w.rigCore[me]! : -1;
    this.x = core >= 0 ? w.jx[core]! : this.looks[0]!;
    this.y = core >= 0 ? w.jy[core]! : this.looks[1]!;
    if (this.seen.length < w.shId.length) this.seen = new Int32Array(w.shId.length);
    for (let i = 0; i < w.shId.length; i++) {
      const id = w.shId[i]! + 1, x = w.shX[i]!, y = w.shY[i]!, by = w.shOwner[i]!;
      // Once seen it can be followed with the eyes, as far as a flash can be seen.
      const known = (by >= 0 && by === me) || this.within(x, y, 1) || ((this.seen[i] === id || (by >= 0 && this.hidden[by] === 0)) && this.within(x, y, GLOW_SIGHT));
      this.seen[i] = known ? id : 0;
    }
  }

  /** In sight of the own rig or of a team-mate; `far`: times as far as they see. */
  private within(x: number, y: number, far: number): boolean {
    const q = this.looks;
    for (let i = 0; i < this.n * 3; i += 3) if (near(q[i]!, q[i + 1]!, x, y, q[i + 2]! * far)) return true;
    return false;
  }

  rig(r: number): boolean { return this.all || r < 0 || this.hidden[r] === 0; }

  /** The shell at this place in the physics' list. */
  shell(i: number): boolean { return this.all || (this.w !== null && this.seen[i] === this.w.shId[i]! + 1); }

  /** Something at a place, done by this rig (-1: nobody, or not known). */
  spot(x: number, y: number, by = -1): boolean {
    const w = this.w;
    // (-1 is nobody, and also the own rig of somebody who has none any more.)
    if (this.all || !w || (by >= 0 && by === this.me)) return true;
    if (this.within(x, y, 1)) return true;
    for (let r = 0; r < w.nr; r++) {
      if (this.hidden[r] !== 0 || w.rigAlive[r] === 0) continue;
      const c = w.rigCore[r]!;
      if (near(w.jx[c]!, w.jy[c]!, x, y, AROUND)) return true;
    }
    return this.mine(w, x, y);
  }

  /** Whether an own shell is here, or has just gone off here. */
  private mine(w: World, x: number, y: number): boolean {
    if (this.me < 0) return false;
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE;
      if (w.events[o] === EV.EXPLOSION && w.events[o + 5] === this.me && near(w.events[o + 1]!, w.events[o + 2]!, x, y, MINE)) return true;
    }
    for (let i = 0; i < w.ns; i++) if (w.shOwner[i] === this.me && w.shLive[i] !== 0 && near(w.shX[i]!, w.shY[i]!, x, y, MINE)) return true;
    return false;
  }

  /** From which side something comes that is not seen, and roughly from how far. */
  from(x: number, y: number): Heard { return noise(this.x, this.y, x, y); }
}
