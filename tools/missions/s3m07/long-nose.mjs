// The boom made longer, to nearly three hundred and braced like a crane, with a big wheel at its tip, and a full hop from the very end of the bridge: 13.1 s. (Begun at x 1470 it takes 16 s, at 1495 15 s, at 1580 it ends in the ravine.)
export const build = (b) => {
  b.beam(9, 4, 12, 4, 'steel'); b.beam(9, -2, 12, 4);
  b.beam(12, 4, 21, 4, 'steel'); b.beam(21, 4, 29, 4);
  b.beam(9, -2, 17, -3, 'steel'); b.beam(17, -3, 25, 0);
  b.beam(17, -3, 12, 4); b.beam(17, -3, 21, 4); b.beam(25, 0, 21, 4); b.beam(25, 0, 29, 4);
  b.part(29, 4, 'bigwheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1550, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2380 || v.me.stuck, 12);
  for (let i = 0; i < 9 && me.see().me.x < 2350; i++) {
    me.hold('right');
    yield* me.until((v) => v.me.fuel > 100, 6);
    yield* me.hop(100);
    yield* me.wait(1.5);
  }
  me.release();
}
