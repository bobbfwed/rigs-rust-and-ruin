// A bridge that stands in the ditch on its own feet, one step above the cradle: flush with the road, as long as the ditch, and a post under every joint.
export const build = (b) => {
  // What holds it.
  b.beam(-2, -2, -2, -3, 'steel'); b.beam(2, -2, 2, -3, 'steel'); b.beam(-2, -2, 2, -3, 'steel');
  b.beam(-2, 2, -6, 2, 'steel'); b.beam(-2, -2, -6, 2, 'steel'); b.beam(2, 2, 6, 2, 'steel'); b.beam(2, -2, 6, 2, 'steel');
  // The deck.
  b.beam(-2, -3, -7, -3, 'steel'); b.beam(-2, -3, 2, -3, 'steel'); b.beam(2, -3, 7, -3, 'steel');
  b.beam(-6, 2, -7, -3, 'steel'); b.beam(6, 2, 7, -3, 'steel'); b.beam(-6, 2, -2, -3, 'steel'); b.beam(6, 2, 2, -3, 'steel');
};
export function* play(me) { yield* me.until((v) => (v.rig('Truck')?.x ?? 0) > 2100, 80); yield* me.wait(8); }
