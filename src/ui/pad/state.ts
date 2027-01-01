// What a handheld controller says, made ready for use: sticks without their trembling in the middle, and which buttons went down since
// the last look. No DOM; `reader.ts` asks the browser.

/** Of a browser's Gamepad only what is used. */
export interface RawPad { mapping?: string; id: string; index: number; connected: boolean; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }

/** So much of a stick's way does nothing: a worn one never comes back to the very middle. */
const DEAD = 0.18;
/** A trigger counts from here on. */
const TRIGGER = 0.35;
const BUTTONS = 17;
/** A stick that has gone this far from where it was is being used. */
const MOVED = 0.3;

/** A stick, both axes together: nothing in the middle, and from there evenly to the rim. */
export function stick(x: number, y: number): { x: number; y: number } {
  const d = Math.hypot(x, y);
  if (!(d > DEAD)) return { x: 0, y: 0 };
  const k = Math.min(1, (d - DEAD) / (1 - DEAD)) / d;
  return { x: x * k, y: y * k };
}

export class PadState {
  left = { x: 0, y: 0 };
  right = { x: 0, y: 0 };
  /** Triggers as far as they are pulled, 0 to 1. */
  pullL = 0;
  pullR = 0;
  /** A controller with shapes instead of letters. */
  shapes = false;
  private readonly down = new Uint8Array(BUTTONS);
  private readonly fresh = new Uint8Array(BUTTONS);
  /** Down since before they could mean what they mean now: they count again once they have been let go. */
  private readonly stale = new Uint8Array(BUTTONS);

  /** The sticks as they were when the player last used something else: a worn one rests anywhere. */
  private base: readonly number[] = [0, 0, 0, 0];
  /** Axes that have been near their middle. One that never was is no stick, but a throttle, or a trigger that rests at its end. */
  private readonly alive = [false, false, false, false];
  private now: number[] = [0, 0, 0, 0];
  /** From now on only what changes counts as being used. */
  settle(): void { this.base = [...this.now]; }

  /**
   * Takes in the state of this moment. True if the player has begun to do something with it: a button went down, or a stick is not where it was. (Not
   * merely that a stick is off its middle: a worn one always is, and would take the game away from the mouse in every frame.)
   */
  take(p: RawPad): boolean {
    const a = (i: number): number => { const v = p.axes[i] ?? 0, n = Number.isFinite(v) ? v : 0; if (Math.abs(n) < 0.5) this.alive[i] = true; return this.alive[i] ? n : 0; };
    this.now = [a(0), a(1), a(2), a(3)];
    this.left = stick(a(0), a(1)); this.right = stick(a(2), a(3));
    this.pullL = p.buttons[6]?.value ?? 0; this.pullR = p.buttons[7]?.value ?? 0;
    this.shapes = /054c|dualsense|dualshock|playstation|wireless controller/i.test(p.id) && !/xbox|045e/i.test(p.id);
    let busy = this.now.some((v, i) => Math.abs(v - this.base[i]!) > MOVED);
    for (let i = 0; i < BUTTONS; i++) {
      const b = p.buttons[i], on = b !== undefined && (b.pressed || b.value > TRIGGER) ? 1 : 0;
      this.fresh[i] = on === 1 && this.down[i] === 0 ? 1 : 0;
      this.down[i] = on;
      if (on === 0) this.stale[i] = 0; else if (this.fresh[i] === 1) busy = true;
    }
    return busy;
  }
  /** The controller is gone, or the page cannot be seen. */
  clear(): void { this.left = { x: 0, y: 0 }; this.right = { x: 0, y: 0 }; this.pullL = this.pullR = 0; this.down.fill(0); this.fresh.fill(0); this.stale.fill(0); this.alive.fill(false); this.now = [0, 0, 0, 0]; this.base = [0, 0, 0, 0]; }
  /** What is down now was meant for something else: a battle has begun, a panel has closed. */
  renew(): void { this.stale.set(this.down); this.fresh.fill(0); }

  held(i: number): boolean { return this.down[i] === 1 && this.stale[i] === 0; }
  pressed(i: number): boolean { return this.fresh[i] === 1 && this.stale[i] === 0; }
  anyHeld(list: readonly number[]): boolean { return list.some(i => this.held(i)); }
  anyPressed(list: readonly number[]): boolean { return list.some(i => this.pressed(i)); }
  /** The button that has just gone down, or null: for choosing one in the settings. */
  get news(): number | null { const i = this.fresh.indexOf(1); return i < 0 ? null : i; }
}
