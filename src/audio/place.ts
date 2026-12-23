// How a sound far away or at the edge of the picture is heard: strength, dullness, side and delay.

/** The camera, as the ears of the player: the world point in the middle, CSS pixels per unit, width in CSS pixels. */
export interface Ear {
  readonly x: number;
  readonly y: number;
  readonly k: number;
  readonly w: number;
}

/** What `hear` found out; filled anew by every call, so that nothing is created in the middle of a battle. */
export interface Heard {
  gain: number;
  /** Everything above this is lost on the way, in Hz. */
  cutoff: number;
  /** -1 left to 1 right. */
  pan: number;
  /** Seconds that the sound takes to arrive. Things in the picture are heard at once. */
  delay: number;
}
export const heard = (): Heard => ({ gain: 0, cutoff: 0, pan: 0, delay: 0 });

export const OPEN = 15000;
/** Half the width of a picture that counts as "close", in world units. */
const NEAR = 700;
/** Beyond the edge of the picture a sound loses half its strength in this distance. */
const FADE = 750;
/** Nothing is heard from further than this beyond the edge. */
export const DEAF = 7000;

/** Half the width of what the ear sees, in world units. */
export const reachOf = (ear: Ear): number => ear.w / 2 / Math.max(0.001, ear.k);

export function hear(ear: Ear, x: number, y: number, out: Heard): Heard {
  const half = reachOf(ear);
  const dx = x - ear.x;
  const dy = y - ear.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const off = Math.max(0, d - half);
  // Zoomed out, everything is a little further away; but the battle never turns into a whisper.
  const wide = Math.min(1.12, Math.max(0.5, Math.pow(half / NEAR, -0.33)));
  const inside = Math.min(1, d / half);
  const away = 1 / (1 + off / FADE);
  out.gain = off > DEAF ? 0 : wide * (1 - 0.3 * inside * inside) * away * Math.sqrt(away);
  out.cutoff = Math.max(260, OPEN * Math.min(1, wide) * (1 - 0.25 * inside) * away * away);
  out.pan = Math.max(-0.8, Math.min(0.8, (dx / half) * 0.65));
  out.delay = Math.min(0.4, off / 7000);
  return out;
}
