// From ledge to ledge, with a short rest on each. Whoever falls begins again where he lies.
export function* play(me) {
  for (;;) {
    let v = me.see();
    if (v.me.onGround) { yield* me.until((q) => q.me.fuel > 150, 10); v = me.see(); }
    const { x, y } = v.me;
    if (y > 1250) {
      // Up beside the first ledge, and from there over it.
      if (x > 1150) yield* me.flyTo(1000, 1370, { through: true, near: 70, secs: 8 });
      yield* me.flyTo(1100, 1100, { through: true, near: 60, secs: 12 });
      yield* me.flyTo(1440, 1120, { near: 50, secs: 12 });
      yield* me.land({ secs: 8 });
    } else if (y > 980) {
      if (!v.gone('cog1')) yield* me.flyTo(1420, 1120, { through: true, secs: 6 });
      yield* me.flyTo(530, 830, { near: 50, secs: 16 });
      yield* me.land({ secs: 8 });
    } else if (y > 700) {
      if (!v.gone('cog2')) yield* me.flyTo(520, 840, { through: true, secs: 6 });
      yield* me.flyTo(1080, 540, { through: true, near: 60, secs: 12 });
      yield* me.flyTo(1440, 560, { near: 50, secs: 12 });
      yield* me.land({ secs: 8 });
    } else yield* me.driveTo(1500, { secs: 5, hops: false });
    yield* me.wait(0.3);
  }
}
