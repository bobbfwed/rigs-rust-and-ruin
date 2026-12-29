// Into the well: a hop over the stones, and two scatterguns at arm's length. The cog lies down there.
export const build = (b) => { b.part(-4, -1, 'scatter', 180); b.part(4, -1, 'scatter', 0); };
export function* play(me) {
  yield* me.driveTo(1440, { hops: false, near: 12 });
  me.hold('right'); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1590 || v.me.y > 800, 3); me.release();
  yield* me.until((v) => v.me.onGround && v.me.y > 900, 5); yield* me.wait(1);
  for (let i = 0; i < 40 && me.see().rig('Mole'); i++) {
    const v = me.see(), m = v.rig('Mole'); if (!m) break;
    if (i % 3 === 0) { me.hold(m.x < v.me.x ? 'right' : 'left'); yield* me.wait(0.5); me.release(); }
    me.aim(Math.atan2(v.me.y - 15 - m.y, m.x - v.me.x) * 180 / Math.PI, 90);
    yield* me.wait(0.5); yield* me.until((v) => v.me.ready >= 1, 6); yield* me.tap('fire'); yield* me.wait(0.4);
  }
}
