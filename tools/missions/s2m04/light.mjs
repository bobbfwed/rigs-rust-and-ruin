// Without plates and gun one thruster is enough, and the gulf is one flight.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(-4, -1, -4, 3); m.cut(-2, -4, -4, -1); m.cut(0, -5, -2, -4); m.cut(-4, -1, -2, 0); m.cut(-2, -2, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.part(0, -2, 'thruster');
};
export function* play(me) {
  yield* me.driveTo(820);
  for (;;) {
    yield* me.wait(0.2);
    let v = me.see();
    if (v.me.x > 1750 && v.me.y < 700) { yield* me.driveTo(2150); continue; }
    if (v.me.onGround && v.me.fuel < 120) { yield* me.until((q) => q.me.fuel > 120 || !q.me.onGround, 20); v = me.see(); }
    if (v.me.y > 900) yield* me.flyTo(v.me.x < 1200 ? 1040 : v.me.x > 1420 ? 1590 : v.me.x, 580, { through: true, secs: 8 });
    yield* me.flyTo(1880, 570, { near: 60, secs: 12 });
    yield* me.land({ secs: 8 });
  }
}
