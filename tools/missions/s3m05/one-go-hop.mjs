// The same with a hop down from the second hill: the last seconds.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1140, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1420, 9);
  me.release();
  yield* me.wait(0.3);
  for (let i = 0; i < 2; i++) {
    const v = me.see(), a = v.rig('Anvil');
    if (!a) return;
    me.aim(Math.atan2(v.me.y - a.y, a.x - v.me.x) * 180 / Math.PI, 100);
    yield* me.wait(0.6);
  }
  me.overcharge();
}
