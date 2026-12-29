// The same, but first the two lamps, from below: the one in the neck and the one under the shoulder.
export const build = (b) => { b.part(4, -1, 'scatter', 0); b.part(-4, -1, 'scatter', 180); b.part(-2, -4, 'cannon', 90); b.part(2, -4, 'cannon', 90); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 740, 14);
  me.release();
  yield* me.until((v) => v.me.onGround && v.me.y > 1000, 5);
  yield* me.wait(0.5);
  for (const n of ['lamp2', 'lamp1']) for (let i = 0; i < 4 && me.see().thing(n); i++) {
    const v = me.see(), p = v.thing(n);
    me.aim(Math.atan2(v.me.y - 40 - p.y, p.x - v.me.x) * 180 / Math.PI, 100);
    yield* me.wait(0.5); yield* me.until((v) => v.me.ready >= 1, 6); yield* me.tap('fire'); yield* me.wait(0.7);
  }
  for (let i = 0; i < 40 && me.see().rig('Mole'); i++) {
    const v = me.see(), m = v.rig('Mole'); if (!m) break;
    if (i % 3 === 0) { me.hold(m.x < v.me.x ? 'right' : 'left'); yield* me.wait(0.6); me.release(); }
    me.aim(Math.atan2(v.me.y - 15 - m.y, m.x - v.me.x) * 180 / Math.PI, 95);
    yield* me.wait(0.5); yield* me.until((v) => v.me.ready >= 1, 6); yield* me.tap('fire'); yield* me.wait(0.4);
  }
}
