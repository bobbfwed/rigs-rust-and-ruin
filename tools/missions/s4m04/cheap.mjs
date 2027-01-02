// The load goes straight down: a foot of its own under the near end of the deck, where the truck comes down on it, and a strut for the far end. A rig cog: a slanting strut at the near end is the obvious saving, and it breaks.
export const build = (b) => {
  b.beam(-2, -2, -2, -3, 'steel'); b.beam(2, -2, 2, -3, 'steel');
  b.beam(-2, -2, 2, -3, 'timber'); b.beam(-2, -3, -7, -3, 'steel'); b.beam(-2, -3, 2, -3, 'steel'); b.beam(2, -3, 7, -3, 'steel'); b.beam(-2, 2, -7, 2, 'timber'); b.beam(-7, 2, -7, -3, 'steel'); b.beam(-7, 2, -2, -3, 'timber'); b.beam(2, 2, 7, -3, 'steel');
};
export function* play(me) { yield* me.until((v) => (v.rig('Truck')?.x ?? 0) > 2100, 80); yield* me.wait(8); }
