// A tower on the cradle carries two long arms, each on a big wheel, and a third wheel is right under the weight. Nothing breaks.
export const build = (b) => {
  b.beam(-2, -2, -2, -6, 'steel'); b.beam(2, -2, 2, -6, 'steel'); b.beam(-2, -6, 2, -6, 'steel'); b.beam(0, -2, 2, -6, 'steel'); b.beam(0, -2, -2, -6, 'steel');
  b.part(0, 2, 'bigwheel');
  b.mirror((m) => {
    m.beam(2, -6, 9, -2, 'steel'); m.beam(2, -2, 9, -2, 'steel'); m.beam(2, 2, 9, -2, 'steel'); m.beam(2, 2, 6, 2, 'steel'); m.beam(9, -2, 6, 2, 'steel'); m.beam(6, 2, 12, 2, 'steel'); m.beam(9, -2, 12, 2, 'steel');
    m.part(12, 2, 'bigwheel');
  });
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 2430, 70); me.release(); yield* me.wait(4); }
