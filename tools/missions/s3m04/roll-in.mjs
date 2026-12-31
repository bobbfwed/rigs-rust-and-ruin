// Two guns and a small cap of timber, but down right after one of its shells has gone up, and then the beam.
// (At rest is enough: on top of the Mole no wheel ever touches the ground.)
export const build = (b) => {
  b.part(4, -1, 'scatter'); b.part(-4, -1, 'scatter'); b.beam(-2, -4, 0, -7); b.beam(2, -4, 0, -7);
};
export function* play(me) {
  // (Nobody sets off at the same moment every time.)
  yield* me.wait(Math.random());
  yield* me.driveTo(1380, { hops: false, secs: 14 });
  yield* me.until((v) => !v.shells.some((s) => !s.mine), 4);
  yield* me.until((v) => v.shells.some((s) => !s.mine), 9);
  // (Some go at once, some look after the shell for a moment.)
  yield* me.wait(Math.random() * 0.5);
  me.hold('right');
  yield* me.until((v) => v.me.y > 740, 14);
  me.release();
  yield* me.until((v) => v.me.y > 980 && Math.abs(v.me.vy) < 60, 5);
  yield* me.wait(0.7);
  for (let i = 0; i < 3; i++) {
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
