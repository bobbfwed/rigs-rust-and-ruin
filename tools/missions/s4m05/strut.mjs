// Five big wheels, and the last struts are too long for what the foot of the hill does to them: it arrives, but not whole.
export const build = (b) => {
  b.beam(-2, -2, -2, -6, 'steel'); b.beam(2, -2, 2, -6, 'steel'); b.beam(-2, -6, 2, -6, 'steel'); b.beam(0, -2, 2, -6, 'steel'); b.beam(0, -2, -2, -6, 'steel');
  b.part(0, 2, 'bigwheel');
  b.mirror((m) => {
    m.beam(2, -6, 7, -3, 'steel'); m.beam(2, -2, 7, -3, 'steel'); m.beam(2, 2, 7, -3, 'steel'); m.beam(2, 2, 6, 2, 'steel'); m.beam(7, -3, 6, 2, 'steel'); m.beam(6, 2, 12, 2, 'steel'); m.beam(7, -3, 12, 2, 'steel');
    m.part(12, 2, 'bigwheel'); m.part(6, 2, 'bigwheel');
  });
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 2430, 70); me.release(); yield* me.wait(4); }
