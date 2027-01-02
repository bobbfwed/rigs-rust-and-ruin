// The bridge with a thin arm down the drain in the far wall: level as far as the drain is, then a second beam down it. A short pole on the deck takes the other cog, and the truck runs it over. A rig cog: a straight arm does not get there.
export const build = (b) => {
  b.beam(-2, -2, -2, -3, 'steel'); b.beam(2, -2, 2, -3, 'steel'); b.beam(-2, -2, 2, -3, 'steel');
  b.beam(-2, 2, -6, 2, 'steel'); b.beam(-2, -2, -6, 2, 'steel'); b.beam(2, 2, 6, 2, 'steel'); b.beam(2, -2, 6, 2, 'steel');
  b.beam(-2, -3, -7, -3, 'steel'); b.beam(-2, -3, 2, -3, 'steel'); b.beam(2, -3, 7, -3, 'steel');
  b.beam(-6, 2, -7, -3, 'steel'); b.beam(6, 2, 7, -3, 'steel'); b.beam(-6, 2, -2, -3, 'steel'); b.beam(6, 2, 2, -3, 'steel');
  b.beam(6, 2, 12, 2, 'timber'); b.beam(12, 2, 18, 2, 'timber'); b.beam(18, 2, 23, 7, 'timber');
  b.beam(-2, -3, 0, -9, 'timber'); b.beam(2, -3, 0, -9, 'timber');
};
export function* play(me) { yield* me.until((v) => (v.rig('Truck')?.x ?? 0) > 2100, 80); yield* me.wait(8); }
