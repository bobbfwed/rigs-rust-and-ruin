// A nose of timber and cable, 200 long, in front of the Core: it is light, and it is held from a mast behind. (Made for the cog at the tip. A cliff: no other rig gets there.)
export const build = (b) => {
  b.beam(-2, 2, -9, 3, 'timber'); b.beam(-9, 3, -19, 2, 'timber'); b.beam(-2, -2, -9, 3, 'timber'); b.beam(-19, 2, -14, -9, 'timber');
  b.beam(-2, -2, -14, -9, 'cable'); b.beam(-19, 2, -25, 3, 'cable'); b.beam(-14, -9, -25, 3, 'steel'); b.beam(-14, -9, -26, 2, 'cable');
  b.beam(-26, 2, -28, -2, 'stone'); b.beam(2, 2, 8, -6, 'timber'); b.beam(8, -6, 20, -5, 'cable'); b.beam(0, -2, -14, -9, 'steel');
  b.beam(0, -2, 2, 0, 'cable');
  b.part(-19, 2, 'bigwheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1560, 20);
  me.release();
  yield* me.until((v) => Math.abs(v.me.vx) < 15, 3);
  // The last steps with short presses.
  for (let i = 0; i < 40; i++) {
    const v = me.see().me;
    if (v.x < 1675) yield* me.tap('right', 0.2); else if (v.x > 1695) yield* me.tap('left', 0.2);
    yield* me.wait(0.35);
  }
}
