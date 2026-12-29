// Tanks, and a hop whenever there is ground below: in the air one is twice as fast.
export const build = (b) => b.mirror((m) => { m.part(2, -4, 'tank'); m.part(4, -1, 'tank'); });
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1090, 15);
  while (me.see().me.x < 3950) {
    const { x } = me.see().me;
    // (Not so that it comes down in the hole, or before the gangway.)
    if ((x > 1410 && x < 1870) || (x > 2060 && x < 2510) || !me.see().me.onGround) { yield* me.wait(0.05); continue; }
    yield* me.hop(100);
    yield* me.wait(0.9);
  }
  yield* me.until((v) => v.me.x > 4230, 10);
  me.release();
}
