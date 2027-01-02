// For the clock: a low cart with two steps of the engine is lost under water, and hops alone are too slow. Both together, and a tank for more hops, are through in time. (A cliff: 12.4 s.)
export const build = (b) => {
  b.mirror((m) => { m.beam(2, 2, 4, 3, 'steel'); m.beam(2, 0, 4, 3, 'steel'); m.part(4, 3, 'wheel'); });
  b.tune('engine'); b.tune('engine'); b.part(0, -2, 'tank');
};
export function* play(me) {
  me.hold('right');
  while (me.see().me.x < 2760) {
    const { x, onGround, fuel } = me.see().me;
    if (x > 560 && onGround && fuel > 100) yield* me.hop(100);
    yield* me.wait(0.1);
  }
  me.release();
}
