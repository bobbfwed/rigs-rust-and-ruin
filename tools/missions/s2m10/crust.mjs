// Up to the near edge of the hollow and stop there: it comes, and stands on the roof that hangs by a neck. Then a shell for the neck, and not for it.
export function* play(me) {
  yield* me.driveTo(1270, { secs: 15 });
  yield* me.until((v) => { const f = v.rig('Second'); return !f || (f.x < 1560 && Math.abs(f.vx) < 40); }, 12);
  me.hold('brace');
  while (me.see().rig('Second') && me.see().me.guns > 0) {
    const f = me.see().rig('Second');
    if (f.y > 600) yield* me.shootAt('Second', { shots: 1, secs: 6 });
    else yield* me.shootAt({ x: 1378, y: 562 }, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
