// From the slope over its head at the lamp, for as long as the plate holds, and then the neck of the roof.
export const build = (b) => { b.part(-2, -4, 'cannon'); };
export function* play(me) {
  yield* me.driveTo(1100, { secs: 15 });
  yield* me.shootAt('lamp1', { shots: 6, secs: 26 });
  yield* me.driveTo(1100, { secs: 15 });
  yield* me.until((v) => { const f = v.rig('Second'); return !f || (f.x < 1700 && Math.abs(f.vx) < 40); }, 12);
  me.hold('brace');
  while (me.see().rig('Second') && me.see().me.guns > 0) {
    const f = me.see().rig('Second');
    if (f.y > 600) yield* me.wait(1); // (It is down there. The water does the rest.)
    else yield* me.shootAt({ x: 1386, y: 562 }, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
