// The aiming ring under the right thumb. Inside it, the direction and the distance from its middle are the aim. Pulled
// out to its rim it also fires, like holding Fire: so one thumb corrects the aim while the guns go on firing.
//
// The rim is as far as the ring goes, so the distance alone would always fire at full power. Instead the rim fires with
// the power at which the thumb last came to rest inside, and at full power if it went straight out. A thin circle in the
// ring shows that power.

/** Radius of the ring, in CSS pixels. */
export const RING_R = 66;
/** The least power is up to here from the middle, full power from there on: before the rim, so that full power can be aimed without firing. */
const LEAST_R = 10, FULL_R = 54;
/** Nearer to the middle than this there is no direction. */
const BLIND_R = 7;
/** This far out it fires, let back to here it stops. (Outside the ring the edge of the screen is only 10 px away.) */
export const RIM_ON = 64, RIM_OFF = 57;
/** It has to be out there for so long: a tap at the rim, or a thumb that flicks across, only aims. */
export const RIM_MS = 120;
/**
 * The thumb rests if its distance changes by no more than this for so long. Longer right after it has landed, when it only
 * looks for the ring, and further out than it has rested already or just before the rim: there it may only be slow on its way out.
 */
const STILL = 8, REST_MS = 160, SLOW_MS = 320;
/** How far out a thumb is on average, over this time: short until it rests, then long, so that the first pixels of the push outward hardly count. */
const SMOOTH_MS = 80, RESTS_MS = 300;
/** This near to the middle it begins anew: no power is chosen there. */
const MIDDLE_R = 18;

export const ringPower = (d: number): number => Math.max(10, Math.min(100, ((d - LEAST_R) / (FULL_R - LEAST_R)) * 100));
/** Where that power is, from the middle. */
export const ringRadius = (power: number): number => LEAST_R + ((FULL_R - LEAST_R) * power) / 100;

/** What the ring needs of the pilot. */
export interface RingHands { hold(what: 'fire', on: boolean, by: string): void; holds(what: 'fire', by: string): boolean; aim: { angle: number; power: number } }

/** One thumb on the ring, from the moment it lands until it is lifted. */
export class RingThumb {
  /** The rim fires now. */
  fires = false;
  /** Where the thumb is, from the middle of the ring; y goes down. */
  x = 0;
  y = 0;
  /** The power it came to rest at; null: nowhere yet, so the rim fires at full power. */
  private rested: number | null = null;
  /** It has been out at the rim, and has not come well inside since: the power stays, also from burst to burst. */
  private locked = false;
  /** Since when it is out at the rim, until it is let back; -1: it is not. */
  private outAt = -1;
  /** Since when it is about as far from the middle as `d`, how far on average, and until when that is counted. */
  private readonly still = { d: -1, from: 0, mean: 0, at: 0 };
  /** Where it landed, and whether it has moved since, in any direction. */
  private land: { x: number; y: number } | null = null;
  private moved = false;

  /** `on`: whether the player lets the rim fire. */
  constructor(private readonly hands: RingHands, private readonly by: string, private readonly on: () => boolean) {}

  /** The power that the rim would fire with, to be shown; null: full. */
  get mark(): number | null { return this.on() && this.rested !== null && this.rested < 99.5 ? this.rested : null; }

  move(x: number, y: number, now: number): void {
    this.x = x; this.y = y;
    this.land ??= { x, y };
    this.look(now);
    // (Afterwards: until now it was the rest of a thumb that has only landed.)
    if (Math.hypot(x - this.land.x, y - this.land.y) > STILL) this.moved = true;
    // (Asked every time: the page may have let go of everything meanwhile, because it lost the focus.)
    if (this.fires && !this.hands.holds('fire', this.by)) this.hands.hold('fire', true, this.by);
  }

  /** Also every frame: a thumb that keeps still sends nothing. */
  look(now: number): void {
    const { hands, x, y } = this, d = Math.hypot(x, y), on = this.on(), out = d >= RIM_ON;
    this.rest(d, now);
    this.locked = out || (this.locked && d >= FULL_R);
    // (From out there to where it stops: a thumb that trembles just at the rim would else begin to wait again and again.)
    this.outAt = d <= RIM_OFF ? -1 : this.outAt < 0 && out ? now : this.outAt;
    const fires = on && this.outAt >= 0 && now - this.outAt >= RIM_MS;
    if (d > BLIND_R) hands.aim = { angle: ((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360, power: on && this.locked ? this.rested ?? 100 : ringPower(d) };
    // (After the aim: the first shot goes where the thumb is now.)
    if (fires !== this.fires) { this.fires = fires; hands.hold('fire', fires, this.by); }
  }

  up(): void { if (this.fires) this.hands.hold('fire', false, this.by); this.fires = false; }

  /** Whether it has come to rest, and at what power. */
  private rest(d: number, now: number): void {
    const s = this.still, middle = d < MIDDLE_R, goes = s.d < 0 || Math.abs(d - s.d) > STILL;
    const long = !this.moved || s.mean >= FULL_R || (this.rested !== null && ringPower(s.mean) > this.rested) ? SLOW_MS : REST_MS;
    if (!goes) { s.mean += (d - s.mean) * (1 - Math.exp((s.at - now) / (now - s.from >= long ? RESTS_MS : SMOOTH_MS))); s.at = now; }
    // (When it goes on, it has been still until now, though no picture was drawn in between.)
    if (middle) this.rested = null;
    else if (s.mean >= MIDDLE_R && !this.locked && s.mean < RIM_ON && now - s.from >= long) this.rested = ringPower(s.mean);
    if (!goes && !middle && !this.locked) return;
    s.d = s.mean = d; s.from = s.at = now;
  }
}
