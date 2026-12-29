// Both lamps hang straight ahead: a flat shot at each while driving, without a stop. An engine makes up for what misses.
export const build = (b) => { b.tune('engine'); };
function* shoot(me, lamp, from, to) {
  me.aim(6, 100);
  yield* me.until((v) => v.me.x > from, 25);
  while (!me.see().gone(lamp) && me.see().me.x < to) {
    const v = me.see(), t = v.thing(lamp);
    // From the muzzle to the lamp, and a little up for the fall of the shell.
    if (t) me.aim(Math.atan2(v.me.y - 50 - t.y, t.x - v.me.x) * 57.3 + (t.x - v.me.x) / 65, 100);
    yield* me.wait(0.45);
    if (me.see().me.ready >= 1) yield* me.tap('fire', 0.1);
  }
}
export function* play(me) {
  me.hold('right');
  yield* shoot(me, 'lamp1', 1690, 1800);
  yield* me.until((v) => v.me.x > 1850, 10);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2535, 10);
  yield* me.hop(100);
  yield* shoot(me, 'lamp2', 3640, 4040);
  yield* me.until((v) => v.me.x > 4220, 20);
  me.release();
}
