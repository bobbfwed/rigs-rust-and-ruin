// One step of engine and two tanks: neither alone is quick enough. A hop whenever there is ground below, but not into the hole.
export const build = (b) => { b.tune('engine'); b.mirror((m) => m.part(2, -4, 'tank')); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1090, 15);
  while (me.see().me.x < 3950) {
    const { x } = me.see().me;
    if ((x > 1410 && x < 1870) || (x > 2060 && x < 2510) || !me.see().me.onGround) { yield* me.wait(0.05); continue; }
    yield* me.hop(100);
    yield* me.wait(0.9);
  }
  yield* me.until((v) => v.me.x > 4230, 10);
  me.release();
}
