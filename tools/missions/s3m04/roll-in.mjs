// Simply rolled in, and one gun more: beside it for as long as it takes, with a step away now and then.
export const build = (b) => { b.part(4, -1, 'scatter', 0); b.part(-4, -1, 'scatter', 180); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 740, 14);
  me.release();
  yield* me.until((v) => v.me.onGround && v.me.y > 1000, 5);
  for (let i = 0; i < 40 && me.see().rig('Mole'); i++) {
    const v = me.see(), m = v.rig('Mole'); if (!m) break;
    if (i % 3 === 0) { me.hold(m.x < v.me.x ? 'right' : 'left'); yield* me.wait(0.6); me.release(); }
    me.aim(Math.atan2(v.me.y - 15 - m.y, m.x - v.me.x) * 180 / Math.PI, 95);
    yield* me.wait(0.5); yield* me.until((v) => v.me.ready >= 1, 6); yield* me.tap('fire'); yield* me.wait(0.4);
  }
}
