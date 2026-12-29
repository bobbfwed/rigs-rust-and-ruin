// From ledge to ledge, with a rest on each. Whoever falls begins again where he lies.
export function* play(me) {
  for (;;) {
    let v = me.see();
    if (v.me.onGround) { yield* me.until((q) => q.me.fuel > 130, 20); v = me.see(); }
    const { x, y } = v.me;
    if (y > 1250) {
      if (x > 1050) yield* me.driveTo(980, { secs: 8, hops: false });
      yield* me.flyTo(1040, 1100, { through: true, near: 60 });
      yield* me.flyTo(1330, 1130, { near: 50 });
      yield* me.land();
    } else if (y > 980) {
      yield* me.flyTo(540, 830, { near: 50 });
      yield* me.land();
    } else if (y > 700) {
      yield* me.flyTo(1080, 540, { through: true, near: 60 });
      yield* me.flyTo(1420, 560, { near: 50 });
      yield* me.land();
    } else yield* me.driveTo(1500, { secs: 5, hops: false });
    yield* me.wait(0.3);
  }
}
