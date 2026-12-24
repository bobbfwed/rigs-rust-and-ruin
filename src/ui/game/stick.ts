// The driving stick under the left thumb: only left and right count, with a rest in the middle.

/** Pulled this far it drives, let back to here it stops: between the two it stays as it was, so it never flutters. */
const ON = 16, OFF = 10;
/** The knob goes this far; pulled further, the whole stick comes along, so that turning round is always near. */
export const STICK_R = 44;

export function stickSide(dx: number, was: -1 | 0 | 1): -1 | 0 | 1 {
  if (Math.abs(dx) >= ON) return dx > 0 ? 1 : -1;
  return was !== 0 && dx * was > OFF ? was : 0;
}
/** What the stick needs of the pilot. */
interface Hands { hold(what: 'left' | 'right', on: boolean, by: string): void; holds(what: 'left' | 'right', by: string): boolean }

/** One thumb on the stick, from the moment it lands until it is lifted. */
export class Thumb {
  side: -1 | 0 | 1 = 0;
  /** `mid`: where the middle of the stick is; `least`: no further left than this. */
  constructor(private readonly hands: Hands, private readonly by: string, public mid: number, private readonly least: number) {}

  move(x: number): void {
    this.mid = Math.max(this.least, stickTrail(this.mid, x));
    const now = stickSide(x - this.mid, this.side);
    if (now !== this.side) this.up();
    this.side = now;
    // (Asked every time: the page may have let go of everything meanwhile, because it lost the focus.)
    if (now && !this.hands.holds(now < 0 ? 'left' : 'right', this.by)) this.hands.hold(now < 0 ? 'left' : 'right', true, this.by);
  }
  up(): void { if (this.side) this.hands.hold(this.side < 0 ? 'left' : 'right', false, this.by); this.side = 0; }
}

/** Where the middle of the stick is after the thumb has gone to `x`. */
export const stickTrail = (mid: number, x: number): number => (x - mid > STICK_R ? x - STICK_R : mid - x > STICK_R ? x + STICK_R : mid);
