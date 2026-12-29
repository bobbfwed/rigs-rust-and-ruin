// First under the ledge on the left for the hidden cog, down again for a rest, then up in one climb.
export function* play(me) {
  while (!me.see().gone('cog3')) {
    yield* me.until((v) => !v.me.onGround || v.me.fuel > 140, 10);
    yield* me.flyTo(560, 1200, { through: true, near: 60, secs: 8 });
    yield* me.flyTo(400, 1080, { secs: 10 });
    yield* me.until((v) => v.gone('cog3'), 0.3);
    if (!me.see().gone('cog3')) yield* me.land({ secs: 6 });
    yield* me.wait(0.1);
  }
  yield* me.land({ x: 760, secs: 10 });
  for (;;) {
    const v = me.see();
    if (v.me.onGround) yield* me.until((q) => q.me.fuel > 200, 15);
    if (v.me.x > 1200 && v.me.y < 660) yield* me.driveTo(1500, { secs: 5, hops: false });
    else {
      yield* me.flyTo(930, 800, { through: true, near: 60, secs: 12 });
      yield* me.flyTo(1020, 560, { through: true, near: 60, secs: 12 });
      yield* me.flyTo(1480, 560, { secs: 12 });
      yield* me.land({ x: 1480, secs: 8 });
    }
    yield* me.wait(0.2);
  }
}
