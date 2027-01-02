// The same truss with a light mast on top for the cog above the hill.
export const build = (b) => {
  b.part(0, 2, 'bigwheel');
  b.mirror((m) => {
    m.beam(2, -2, 0, -6, 'steel'); m.beam(0, -6, 8, -3, 'steel'); m.beam(2, 2, 8, -3, 'steel'); m.beam(8, -3, 11, 2, 'steel'); m.beam(2, 2, 11, 2, 'steel');
    m.part(11, 2, 'bigwheel');
    m.beam(2, -2, 0, -10, 'steel');
  });
  b.beam(0, -6, 0, -10, 'timber');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 2430, 70); me.release(); yield* me.wait(4); }
