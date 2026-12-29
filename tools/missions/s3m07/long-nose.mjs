// A nose of nearly three hundred, braced like a crane, and a hop at the end of the bridge: the big wheel at the tip pulls the rest over the edge.
export const build = (b) => {
  b.beam(5, 4, 13, 4, 'steel'); b.beam(13, 4, 21, 4, 'steel'); b.beam(21, 4, 29, 4);
  b.beam(5, -1, 9, -5, 'steel'); b.beam(2, -2, 9, -5, 'steel'); b.beam(9, -5, 17, -4, 'steel'); b.beam(17, -4, 25, 0);
  b.beam(9, -5, 5, 4, 'steel'); b.beam(9, -5, 13, 4, 'steel'); b.beam(17, -4, 13, 4); b.beam(17, -4, 21, 4); b.beam(25, 0, 21, 4); b.beam(25, 0, 29, 4);
  b.part(29, 4, 'bigwheel');
};
export function* play(me) {
  yield* me.driveTo(1350);
  yield* me.shootAt('Toll Keeper', { shots: 8, secs: 35 });
  me.hold('right');
  yield* me.until((v) => v.me.x > 1520, 8);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2350 || v.me.stuck, 12);
  if (me.see().me.x < 2300) {
    // The hind wheel hangs on the edge: rest until there is fuel for one more.
    me.release();
    yield* me.until((v) => v.me.fuel > 105, 14);
    me.hold('right');
    yield* me.hop(100);
  }
  yield* me.driveTo(2440, { secs: 20 });
}
