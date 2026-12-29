// Over each hill without stopping, so that the shell comes down behind; a wait between the hills until it has loaded again; and the Core's own beam from close by.
export function* play(me) {
  const shot = (v) => v.shells.some((s) => !s.mine);
  me.hold('right');
  yield* me.until((v) => shot(v) || v.me.x > 1010, 12);
  const t = me.see().t;
  yield* me.until((v) => v.me.x > 1010, 9);
  me.release();
  yield* me.until((v) => v.t > t + 7.5, 9);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1420, 12);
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
