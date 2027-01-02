// The same bridge. It hops for the cog before the truck is there, and comes down where it was.
export const build = (b) => {
  // What holds it.
  b.beam(-2, -2, -2, -3, 'steel'); b.beam(2, -2, 2, -3, 'steel'); b.beam(-2, -2, 2, -3, 'steel');
  b.beam(-2, 2, -6, 2, 'steel'); b.beam(-2, -2, -6, 2, 'steel'); b.beam(2, 2, 6, 2, 'steel'); b.beam(2, -2, 6, 2, 'steel');
  // The deck.
  b.beam(-2, -3, -7, -3, 'steel'); b.beam(-2, -3, 2, -3, 'steel'); b.beam(2, -3, 7, -3, 'steel');
  b.beam(-6, 2, -7, -3, 'steel'); b.beam(6, 2, 7, -3, 'steel'); b.beam(-6, 2, -2, -3, 'steel'); b.beam(6, 2, 2, -3, 'steel');
};
export function* play(me) { yield* me.wait(1); for (let i = 0; i < 3 && !me.see().gone('cog1'); i++) { yield* me.hop(100); yield* me.wait(2.2); } yield* me.until((v) => (v.rig('Truck')?.x ?? 0) > 2100, 80); yield* me.wait(8); }
