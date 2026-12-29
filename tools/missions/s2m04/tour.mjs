// The same rig with the tank: up over the rock for the one cog, a rest on it, the other one below the far edge, and out.
export const build = (b) => {
  b.unpart(0, -4); b.cut(0, -2, 0, -4);
  b.mirror((m) => { m.cut(2, -2, 0, -4); m.cut(2, -2, 4, -1); m.cut(2, 0, 4, -1); m.cut(4, 3, 4, -1); });
  b.mirror((m) => m.part(2, 2, 'thruster'));
  b.part(0, 2, 'tank');
};

export function* play(me) {
  yield* me.driveTo(720);
  for (;;) {
    yield* me.wait(0.2);
    let v = me.see();
    if (v.me.onGround && v.me.fuel < 262) { yield* me.until((q) => q.me.fuel > 262 || !q.me.onGround, 20); v = me.see(); }
    const high = !v.gone('cog1'), under = !v.gone('cog2');
    if (high) {
      if (v.me.y > 900) yield* me.flyTo(1040, 600, { through: true, secs: 8 });
      yield* me.flyTo(1320, 440, { near: 30, secs: 12 });
      yield* me.land({ x: 1320, secs: 8 });
    } else if (under) {
      if (v.me.y < 900 && v.me.x < 1500) { yield* me.flyTo(v.me.x + 50, 600, { through: true, secs: 4 }); yield* me.flyTo(1580, 640, { near: 60, secs: 8 }); }
      yield* me.flyTo(1615, 800, { near: 30, secs: 8 });
      yield* me.until((q) => q.gone('cog2'), 0.4);
      if (!me.see().gone("cog2") || me.see().me.fuel < 110) yield* me.land({ secs: 6 });
    } else if (v.me.x > 1760 && v.me.y < 600) yield* me.driveTo(2150);
    else {
      yield* me.flyTo(1600, 440, { through: true, secs: 8 });
      yield* me.flyTo(1870, 460, { near: 60, secs: 8 });
      yield* me.land({ secs: 6 });
    }
  }
}
