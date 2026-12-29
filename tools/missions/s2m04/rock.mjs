// Two thrusters on the rig as it is, plates and all: to the rock, a rest there, and on.
export const build = (b) => b.mirror((m) => m.part(2, 2, 'thruster'));
export function* play(me) {
  yield* me.driveTo(760);
  for (;;) {
    yield* me.wait(0.3);
    let v = me.see();
    if (v.me.onGround && v.me.fuel < 145) { yield* me.until((q) => q.me.fuel > 145 || !q.me.onGround, 20); v = me.see(); }
    const { x, y } = v.me;
    if (x > 1750 && y < 700) { yield* me.driveTo(2150); continue; }
    if (y < 1000 && y > 690 && x < 1150) { yield* me.driveTo(740, { secs: 15 }); continue; }
    if (y > 900) {
      // Down on the floor: up again beside the rock.
      yield* me.driveTo(x < 1320 ? 1040 : 1590, { secs: 8, hops: false });
      yield* me.until((q) => q.me.fuel > 145, 15);
      yield* me.flyTo(x < 1320 ? 1060 : 1590, x < 1320 ? 690 : 580, { through: true, secs: 6 });
    }
    if (me.see().me.x < 1180) { yield* me.flyTo(1000, 600, { through: true, secs: 4 }); yield* me.flyTo(1310, 640, { near: 60, secs: 6 }); }
    else yield* me.flyTo(1860, 560, { through: true, near: 70, secs: 7 });
    yield* me.land({ secs: 5 });
  }
}
