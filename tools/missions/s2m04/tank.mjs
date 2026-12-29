// Two thrusters and a tank for them: the whole rig over the gulf in one flight.
export const build = (b) => { b.mirror((m) => m.part(2, 2, 'thruster')); b.part(0, 2, 'tank'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 760, 10);
  me.release();
  for (;;) {
    yield* me.wait(0.1);
    let v = me.see();
    if (v.me.x > 1750 && v.me.y < 700) { yield* me.driveTo(2150); continue; }
    if (v.me.onGround && v.me.fuel < 200) { yield* me.until((q) => q.me.fuel > 200 || !q.me.onGround, 20); v = me.see(); }
    if (v.me.y > 900) yield* me.flyTo(v.me.x < 1320 ? 1040 : 1590, 580, { through: true, secs: 8 });
    yield* me.flyTo(1880, 570, { through: true, secs: 12 });
    yield* me.land({ secs: 8 });
  }
}
