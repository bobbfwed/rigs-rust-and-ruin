// Down into the chasm, and out on the far side: big wheels, and hops against the wall.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 1050, 8);
  yield* me.wait(1);
  yield* me.until((v) => v.me.fuel > 150, 6);
  for (let i = 0; i < 90 && me.see().me.x < 2300; i++) {
    if (Math.abs(me.see().me.vx) < 40 && me.see().me.fuel > 100) yield* me.hop(100);
    yield* me.wait(0.5);
  }
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
