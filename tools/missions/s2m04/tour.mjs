// One thruster and a tank on the light cart: up over the rock for the one cog, a rest on it, the other one below the far edge, and out.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(-4, -1, -4, 3); m.cut(-2, -4, -4, -1); m.cut(0, -5, -2, -4); m.cut(-4, -1, -2, 0); m.cut(-2, -2, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.part(0, -2, 'thruster'); b.part(0, 2, 'tank');
};
export function* play(me) {
  yield* me.driveTo(820);
  for (;;) {
    yield* me.wait(0.2);
    let v = me.see();
    if (v.me.onGround && v.me.fuel < 200) { yield* me.until((q) => q.me.fuel > 200 || !q.me.onGround, 20); v = me.see(); }
    const high = !v.gone('cog1'), under = !v.gone('cog2');
    if (high) {
      if (v.me.y > 900) yield* me.flyTo(1040, 600, { through: true, secs: 8 });
      yield* me.flyTo(1320, 440, { near: 30, secs: 12 });
      yield* me.land({ x: 1320, secs: 8 });
    } else if (under) {
      if (v.me.y < 900 && v.me.x < 1500) { yield* me.flyTo(v.me.x + 50, 600, { through: true, secs: 4 }); yield* me.flyTo(1580, 640, { near: 60, secs: 8 }); }
      yield* me.flyTo(1625, 830, { near: 30, secs: 8 });
      yield* me.until((q) => q.gone('cog2'), 0.4);
      if (!me.see().gone('cog2')) yield* me.land({ secs: 6 });
    } else if (v.me.x > 1750 && v.me.y < 700) yield* me.driveTo(2150);
    else {
      yield* me.flyTo(1590, 570, { through: true, secs: 8 });
      yield* me.flyTo(1880, 570, { near: 60, secs: 8 });
      yield* me.land({ secs: 6 });
    }
  }
}
