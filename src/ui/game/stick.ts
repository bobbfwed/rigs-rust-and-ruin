// The stick under the left thumb. Sideways it drives. For a rig that flies it does more: pulled up it burns the
// thrusters, and in the air its sideways pull angles the rig, so that one thumb flies and the other one aims and fires.

/** Pulled this far it drives, let back to here it stops: between the two it stays as it was, so it never flutters. */
const ON = 16, OFF = 10;
/** The same for the thrusters, upward. A little further, and steep enough: a thumb that drives wanders up and down. */
const UP_ON = 20, UP_OFF = 11, STEEP = 0.4;
/** The knob goes this far; pulled further, the whole stick comes along, so that turning round is always near. */
export const STICK_R = 44;
/** So much of a sideways pull leans the rig not at all. */
const STILL = 7;

export function stickSide(dx: number, was: -1 | 0 | 1): -1 | 0 | 1 {
  if (Math.abs(dx) >= ON) return dx > 0 ? 1 : -1;
  return was !== 0 && dx * was > OFF ? was : 0;
}
/** Whether a pull burns the thrusters: `up` pixels upward and `dx` sideways. */
export const stickLift = (up: number, dx: number, was: boolean): boolean => (was ? up > UP_OFF : up >= UP_ON && up >= Math.abs(dx) * STEEP);
/** How far a sideways pull leans the rig, -1 to 1. */
export const stickLean = (dx: number): number => (Math.abs(dx) <= STILL ? 0 : Math.sign(dx) * Math.min(1, (Math.abs(dx) - STILL) / (STICK_R - STILL - 4)));

type What = 'left' | 'right' | 'jump';
/** What the stick needs of the pilot. */
export interface Hands { hold(what: What, on: boolean, by: string): void; holds(what: What, by: string): boolean; /** Whether the rig flies now. */ flies: boolean; /** The sideways pull, -1 to 1. */ pull: number }

/** One thumb on the stick, from the moment it lands until it is lifted. */
export class Thumb {
  side: -1 | 0 | 1 = 0;
  lift = false;
  /** `mid`, `high`: where the middle of the stick is; `least`: no further left than this; `top`, `low`: no higher and no lower. */
  constructor(private readonly hands: Hands, private readonly by: string, public mid: number, public high: number, private least: number, private top: number, private low: number) {}

  /**
   * The page has moved under the thumb: full screen came or went, or a bar of the browser. The thumb, which has not, is
   * now this much further right and down in the page; its pull, and what it holds, stay as they are.
   */
  shift(dx: number, dy: number, least: number, top: number, low: number): void {
    this.mid += dx; this.high += dy;
    this.least = Math.min(least, this.mid); this.top = Math.min(top, this.high); this.low = Math.max(low, this.high);
  }

  move(x: number, y: number): void {
    const { hands, by } = this;
    this.mid = Math.max(this.least, stickTrail(this.mid, x));
    this.high = Math.max(this.top, Math.min(this.low, stickTrail(this.high, y)));
    const now = stickSide(x - this.mid, this.side), lift = hands.flies && stickLift(this.high - y, x - this.mid, this.lift);
    if (now !== this.side) this.letSide();
    if (lift !== this.lift) this.letLift();
    this.side = now; this.lift = lift;
    hands.pull = stickLean(x - this.mid);
    // (Asked every time: the page may have let go of everything meanwhile, because it lost the focus.)
    if (now && !hands.holds(now < 0 ? 'left' : 'right', by)) hands.hold(now < 0 ? 'left' : 'right', true, by);
    if (lift && !hands.holds('jump', by)) hands.hold('jump', true, by);
  }
  up(): void { this.hands.pull = 0; this.letSide(); this.letLift(); }
  private letSide(): void { if (this.side) this.hands.hold(this.side < 0 ? 'left' : 'right', false, this.by); this.side = 0; }
  private letLift(): void { if (this.lift) this.hands.hold('jump', false, this.by); this.lift = false; }
}

/** Where the middle of the stick is after the thumb has gone to `x`. */
export const stickTrail = (mid: number, x: number): number => (x - mid > STICK_R ? x - STICK_R : mid - x > STICK_R ? x + STICK_R : mid);
