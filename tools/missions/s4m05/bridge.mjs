// One big wheel right under the weight, one far out on each side, and a plain truss of ten beams between them, no strut longer than it can bear. A rig cog: with four wheels and a tower on the cradle it costs half as much again.
export const build = (b) => {
  b.part(0, 2, 'bigwheel');
  b.mirror((m) => {
    m.beam(2, -2, 0, -6, 'steel'); m.beam(0, -6, 8, -3, 'steel'); m.beam(2, 2, 8, -3, 'steel'); m.beam(8, -3, 11, 2, 'steel'); m.beam(2, 2, 11, 2, 'steel');
    m.part(11, 2, 'bigwheel');
  });
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 2430, 70); me.release(); yield* me.wait(4); }
