// The first idea: two more guns, no roof, no waiting. Straight in, the beam, and shooting until one of the two is gone. It wins now and then.
export const build = (b) => {
  b.part(-2, -4, 'scatter', 180); b.part(2, -4, 'scatter', 180);
};
export function* play(me) {
  yield* me.wait(Math.random());
  me.hold('right');
  yield* me.until((v) => v.me.x > 1540, 14);
  me.release();
  yield* me.until((v) => v.me.onGround && v.me.y > 1000, 5);
  yield* me.wait(0.3);
  { const v = me.see(), m = v.rig('Mole'); if (m) me.aim(Math.atan2(v.me.y - m.y, m.x - v.me.x) * 180 / Math.PI, 95); }
  yield* me.wait(0.8);
  me.overcharge();
  yield* me.wait(0.4);
  while (me.see().rig('Mole')) {
    const v = me.see(), m = v.rig('Mole');
    me.aim((Math.atan2(v.me.y - 25 - m.y, m.x - v.me.x) * 180 / Math.PI + 360) % 360, 100);
    if (Math.hypot(m.x - v.me.x, m.y - v.me.y) < 250) me.hold('fire');
    yield* me.wait(0.25);
  }
}
