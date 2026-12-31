// Straight in with two guns and a small cap of timber over the Core. From below first the two lamps, then the beam.
// (At rest is enough: on top of the Mole no wheel ever touches the ground.)
export const build = (b) => {
  b.part(4, -1, 'scatter'); b.part(-4, -1, 'scatter'); b.beam(-2, -4, 0, -7); b.beam(2, -4, 0, -7);
  // A roof on both shoulders, of timber: a shell that comes down goes off up there.
};
export function* play(me) {
  // (Nobody sets off at the same moment every time.)
  yield* me.wait(Math.random());
  me.hold('right');
  yield* me.until((v) => v.me.y > 740, 14);
  me.release();
  yield* me.until((v) => v.me.y > 980 && Math.abs(v.me.vy) < 60, 5);
  yield* me.wait(0.3);
  for (const n of ['lamp2', 'lamp1']) for (let i = 0; i < 4 && me.see().thing(n); i++) {
    const v = me.see(), p = v.thing(n);
    me.aim(Math.atan2(v.me.y - 40 - p.y, p.x - v.me.x) * 180 / Math.PI, 100);
    yield* me.wait(0.5); yield* me.until((v) => v.me.ready >= 1, 6); yield* me.tap('fire'); yield* me.wait(0.7);
  }
  for (let i = 0; i < 2; i++) {
    const v = me.see(), m = v.rig('Mole');
    if (m) me.aim(Math.atan2(v.me.y - m.y, m.x - v.me.x) * 180 / Math.PI, 95);
    yield* me.wait(0.6);
  }
  me.overcharge();
  yield* me.wait(0.5);
  while (me.see().rig('Mole')) {
    const v = me.see(), m = v.rig('Mole');
    me.aim(Math.atan2(v.me.y - 15 - m.y, m.x - v.me.x) * 180 / Math.PI, 95);
    yield* me.wait(0.1);
    if (me.see().me.ready >= 1) yield* me.tap('fire');
  }
}
