// The camera of a battle and of a rehearsal. "Me": the player's own rig, and as much of what happens near
// it as fits; also where the player's own shells go. "Action": wherever something flies or has just gone
// off. A tapped player is followed; a hand on the view stops all of it. A mission can name a foe that is kept in
// the picture beside the player's rig (`FoeDef.inView`).

import type { Camera, Eyes } from '../../render/index';
import { EV, EV_STRIDE } from '../../sim/physics';
import type { World } from '../../sim/physics';

export type Follow = 'me' | 'action' | 'free' | number;

/** How long a place stays interesting, in ticks. */
const MEMORY = 110;
/** Updates (about sixty a second) without anything near before the camera comes close again. */
const CALM = 45;
/** How far around the own rig, or around the action, other things count, in units. */
const WIDE = 1500, HIGH = 950, OWN = 2600;
/** No further out than this to have the guardian in the picture too, or the own rig gets too small to steer: on a phone, and else. Once both are in, a little less will do, so that it does not come and go. */
const FAR_SMALL = 0.4, FAR = 0.6, KEEP = 0.93;
/** The guardian and the own rig with room around their Cores, in units; and between that and the edge of the picture, in pixels. */
const ROOM = 120, RIM = 6;
/** Updates in which the picture goes over to showing both, or back; for how long it stays where the guardian was destroyed; and until it has come to rest after that. */
const OVER = 50, STAY = 80, REST = 45;

export class BattleCam {
  follow: Follow = 'me';
  private spots: { x: number; y: number; r: number; until: number }[] = [];
  /** Updates since the last thing happened near the rig, and whether the camera has come close to it. */
  private calm = CALM;
  private close = false;
  private anchor: { x: number; y: number; until: number } | null = null;

  /** What the player may see: the camera goes nowhere else. Null: everything. */
  eyes: Eyes | null = null;
  /** Somebody steers by hand: the camera stays with the own rig (or Core), looks a little ahead, and as near as the player wants (null: as is usual). */
  hands: { loose: boolean; near: number | null; x: number; y: number; byHand?: boolean } | null = null;
  /** The rig of a mission that stays in the picture beside the own one while it lives, or -1. */
  guardian = -1;
  /** How far the picture has gone over to showing both: 0 not at all, 1 all the way. Where the guardian was last, and how long that is still worth a look. */
  private both = 0;
  private gx = 0;
  private gy = 0;
  private stay = 0;
  private restless = 0;
  /** The picture goes over to showing both, or back. The own rig moves on the screen meanwhile although nobody steers it: a mouse that lies still means no other aim by that. */
  get turning(): boolean { return this.restless > 0; }

  constructor(private readonly cam: Camera, private readonly small: () => boolean) {}

  begin(playing: boolean): void { this.follow = playing ? 'me' : 'action'; this.spots = []; this.anchor = null; this.calm = CALM; this.close = false; this.both = this.stay = this.restless = 0; }

  private shell(i: number): boolean { return this.eyes?.shell(i) ?? true; }

  /** After every tick. */
  take(w: World): void {
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE, k = w.events[o]!;
      const e = this.eyes, shown = !e || (k === EV.EXPLOSION ? e.spot(w.events[o + 1]!, w.events[o + 2]!, w.events[o + 5]!) : e.rig(w.events[o + 3]!));
      if (shown && (k === EV.EXPLOSION || k === EV.CORE_LOST || k === EV.CORE_OUT)) this.spots.push({ x: w.events[o + 1]!, y: w.events[o + 2]!, r: k === EV.EXPLOSION ? 90 : 200, until: w.tick + MEMORY * (k === EV.EXPLOSION ? 1 : 2) });
    }
    if (this.spots.length && this.spots[0]!.until < w.tick) this.spots = this.spots.filter(s => s.until >= w.tick);
  }

  /** `mine`, `followed`: indexes of rigs in the world, or -1. `sees`: whether the player sees a rig now. */
  update(w: World, mine: number, followed: number, sees: (rig: number) => boolean): void {
    if (this.follow === 'free') return;
    const alive = (i: number): boolean => i >= 0 && w.rigAlive[i] !== 0;
    if (typeof this.follow === 'number' && (!alive(followed) || !sees(followed))) this.follow = alive(mine) ? 'me' : 'action';
    if (this.follow === 'me' && !alive(mine)) this.follow = 'action';
    const c = this.cam, q = this.hands;
    if (q && this.follow === 'me') {
      const j = w.rigCore[mine]!, k = q.near ?? (q.loose ? (this.small() ? 1.05 : 1.45) : this.small() ? 0.8 : 1.15);
      // (A loose Core goes up and down faster than the view glides after it.)
      const high = q.loose ? Math.max(-90, Math.min(90, w.jvy[j]! * 0.22)) : 0;
      if (this.guardian >= 0 && this.withGuardian(w, j, k, q, sees)) return;
      c.lookAt(w.jx[j]! + w.jvx[j]! * 0.3 + q.x + (c.padR - c.padL) / 2 / k, w.jy[j]! + high + q.y - 20 / k + (c.padB - c.padT) / 2 / k, k);
      return;
    }
    const at = (i: number): [number, number] => [w.jx[w.rigCore[i]!]!, w.jy[w.rigCore[i]!]!];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const put = (x: number, y: number, r: number): void => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };

    if (this.follow === 'action') this.goToAction(w, sees, put, at, alive);
    else {
      const who = typeof this.follow === 'number' ? followed : mine;
      const [cx, cy] = at(who);
      put(cx, cy, 170);
      let alone = true;
      const nearby = (x: number, y: number, wide: number): boolean => Math.abs(x - cx) < wide && Math.abs(y - cy) < (wide * HIGH) / WIDE;
      for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0 && this.shell(i) && w.shY[i]! > -500 && nearby(w.shX[i]!, w.shY[i]!, w.shOwner[i] === who ? OWN : WIDE * 0.7)) { alone = false; put(w.shX[i]!, w.shY[i]!, 60); }
      for (const s of this.spots) if (nearby(s.x, s.y, WIDE)) { alone = false; put(s.x, s.y, s.r); }
      for (let i = 0; i < w.nr; i++) if (i !== who && alive(i) && sees(i)) { const [x, y] = at(i); if (nearby(x, y, WIDE * 0.8)) { alone = false; put(x, y, 110); } }
      if (alone) {
        // Nobody near: close to the rig, a little ahead of it, so that the ground it crosses can be seen well.
        if (this.calm < CALM) { this.calm++; if (this.close) return; } else this.close = true;
        if (this.close) { c.fitBox(cx - 150 + w.jvx[w.rigCore[who]!]! * 0.9, cy - 125, cx + 150 + w.jvx[w.rigCore[who]!]! * 0.9, cy + 75, 20, this.small() ? 2.1 : 2.9); return; }
      } else { this.calm = 0; this.close = false; }
    }
    if (!(x1 > x0)) return;
    // Only move when something is about to leave the picture, or there is far too much around it.
    const need = Math.max((x1 - x0) / (c.w - c.padL - c.padR), (y1 - y0) / (c.h - c.padT - c.padB));
    const l = c.tx - (c.w / 2 - c.padL) / c.tk, r = c.tx + (c.w / 2 - c.padR) / c.tk;
    const t = c.ty - (c.h / 2 - c.padT) / c.tk, b = c.ty + (c.h / 2 - c.padB) / c.tk;
    if (x0 >= l && x1 <= r && y0 >= t && y1 <= b && need * c.tk > 0.4) return;
    c.fitBox(x0, y0, x1, y1, 50, this.small() ? 1.3 : 2);
  }

  /** With hands on the controls: the own rig (its Core is joint `j`, its usual zoom `k0`) and the guardian in one picture. False: as without a guardian. */
  private withGuardian(w: World, j: number, k0: number, q: { loose: boolean; x: number; y: number; byHand?: boolean }, sees: (rig: number) => boolean): boolean {
    const c = this.cam, g = this.guardian, small = this.small(), was = this.both;
    // (How near the player wants to be goes before all this, and at once.)
    if (q.byHand) this.both = this.stay = 0;
    else {
      if (w.rigAlive[g] !== 0 && sees(g)) { this.gx = w.jx[w.rigCore[g]!]!; this.gy = w.jy[w.rigCore[g]!]!; this.stay = STAY; }
      else if (this.stay > 0) this.stay--;
      // (A loose Core has no guns, is quick, and small.)
      const least = (small ? FAR_SMALL : FAR) * (was > 0 ? KEEP : 1), on = this.stay > 0 && !q.loose && this.fitting(w.jx[j]!, w.jy[j]!) >= least;
      this.both = Math.max(0, Math.min(1, was + (on ? 1 : -1) / OVER));
    }
    if (this.both !== was) this.restless = REST; else if (this.restless > 0) this.restless--;
    if (this.both === 0) return false;

    const x = w.jx[j]!, y = w.jy[j]!, k1 = Math.min(k0, Math.max(this.fitting(x, y), (small ? FAR_SMALL : FAR) * KEEP));
    // Where the own rig usually is on the screen. There it stays, moved only as far as the guardian needs it: with the mouse the aim goes by the way from the gun to the mouse.
    const sx = c.w / 2 - (c.padR - c.padL) / 2 - w.jvx[j]! * 0.3 * k0 - q.x * c.tk, sy = c.h / 2 + 20 - (c.padB - c.padT) / 2 - q.y * c.tk;
    const l = c.padL + RIM + (x - Math.min(x, this.gx) + ROOM) * k1, r = c.w - c.padR - RIM - (Math.max(x, this.gx) - x + ROOM) * k1;
    // (On a phone the lower half belongs to the thumbs: what stands there lies under the buttons. But no higher than that needs, or the arrow of the aim ends under the bar at the top.)
    const t = c.padT + RIM + (y - Math.min(y, this.gy) + ROOM) * k1, b = (small ? c.h / 2 : c.h - c.padB - RIM) - (Math.max(y, this.gy) - y + (small ? ROOM / 2 : ROOM)) * k1;
    const ox = Math.max(l, Math.min(r, sx)), oy = Math.max(t, Math.min(b, sy));
    const s = this.both * this.both * (3 - 2 * this.both), k = k0 * Math.exp(Math.log(k1 / k0) * s);
    c.lookAt(x - (sx + (ox - sx) * s - c.w / 2) / k, y - (sy + (oy - sy) * s - c.h / 2) / k, k);
    return true;
  }
  /** The zoom at which the guardian and something at x, y just fit into the picture together. */
  private fitting(x: number, y: number): number {
    const c = this.cam;
    return Math.min((c.w - c.padL - c.padR - 2 * RIM) / (Math.abs(this.gx - x) + 2 * ROOM), (c.h - c.padT - 2 * RIM) / (Math.abs(this.gy - y) + 2 * ROOM));
  }

  /** The things nearest to where the action is, and it stays there for a while before it goes elsewhere. */
  private goToAction(w: World, sees: (rig: number) => boolean, put: (x: number, y: number, r: number) => void, at: (i: number) => [number, number], alive: (i: number) => boolean): void {
    const things: { x: number; y: number; r: number }[] = this.spots.map(s => ({ x: s.x, y: s.y, r: s.r }));
    for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0 && this.shell(i) && w.shY[i]! > -500) things.push({ x: w.shX[i]!, y: w.shY[i]!, r: 60 });
    const a = this.anchor;
    const near = (x: number, y: number, p: { x: number; y: number }): boolean => Math.abs(x - p.x) < WIDE && Math.abs(y - p.y) < HIGH;
    if (things.length && (!a || (w.tick > a.until && !things.some(q => near(q.x, q.y, a))))) { const q = things[things.length - 1]!; this.anchor = { x: q.x, y: q.y, until: w.tick + 90 }; }
    if (!this.anchor) {
      // Nothing yet: the nearest rig one can see.
      let best = Infinity;
      for (let i = 0; i < w.nr; i++) if (alive(i) && sees(i)) { const [x, y] = at(i), d = Math.hypot(x - this.cam.tx, y - this.cam.ty); if (d < best) { best = d; this.anchor = { x, y, until: 0 }; } }
    }
    const p = this.anchor;
    if (!p) return;
    let sx = 0, sy = 0, n = 0;
    for (const q of things) if (near(q.x, q.y, p)) { put(q.x, q.y, q.r); sx += q.x; sy += q.y; n++; }
    for (let i = 0; i < w.nr; i++) if (alive(i) && sees(i)) { const [x, y] = at(i); if (near(x, y, p)) put(x, y, 110); }
    if (n) { p.x += (sx / n - p.x) * 0.02; p.y += (sy / n - p.y) * 0.02; }
  }
}
