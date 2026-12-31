// With the roof, but first in one jump over the mouth of the well, for the cog on the far rim, and down from there.
// (At rest is enough: on top of the Mole no wheel ever touches the ground.)
export const build = (b) => {
  b.part(4, -1, 'scatter'); b.part(-4, -1, 'scatter');
  // A roof on both shoulders, of timber: a shell that comes down goes off up there.
  b.mirror((m) => { m.beam(4, -1, 5, -5); m.beam(2, -4, 5, -5); });
};
export function* play(me) {
  // (Nobody sets off at the same moment every time.)
  yield* me.wait(Math.random());
  me.hold('right');
  yield* me.until((v) => v.me.x > 1320, 14);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1790 && v.me.onGround, 5);
  me.release();
  if (me.see().thing('cog1')) yield* me.driveTo(me.see().thing('cog1').x, { hops: false, secs: 4 });
  me.hold('left');
  yield* me.until((v) => v.me.y > 740, 8);
  me.release();
  yield* me.until((v) => v.me.y > 980 && Math.abs(v.me.vy) < 60, 5);
  yield* me.wait(0.7);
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
