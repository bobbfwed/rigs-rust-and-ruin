// Stone and gun off, two thrusters: enough for half the gulf. Down on the rock, a full tank, and on.
export const build = (b) => {
  b.unpart(0, -4); b.cut(0, -2, 0, -4);
  b.mirror((m) => { m.cut(2, -2, 0, -4); m.cut(2, -2, 4, -1); m.cut(2, 0, 4, -1); m.cut(4, 3, 4, -1); });
  b.mirror((m) => m.part(2, 2, 'thruster'));
};
export function* play(me) {
  yield* me.driveTo(740);
  for (;;) {
    yield* me.wait(0.2);
    const { x, y } = me.see().me;
    if (x > 1760 && y < 600) { yield* me.driveTo(2150); continue; }
    yield* me.until((v) => v.me.onGround && v.me.fuel > 152, 15);
    if (y > 850) {
      // Down on the floor: a way up beside the rock.
      yield* me.driveTo(x < 1300 ? 1040 : 1600, { secs: 8, hops: false });
      yield* me.until((v) => v.me.fuel > 152, 15);
      if (x < 1300) { yield* me.flyTo(1050, 650, { through: true, secs: 6 }); yield* me.flyTo(1250, 650, { near: 60, secs: 5 }); }
      else { yield* me.flyTo(1630, 480, { through: true, secs: 7 }); yield* me.flyTo(1860, 480, { through: true, near: 60, secs: 6 }); }
    } else if (x < 1090) yield* me.flyTo(1290, 640, { near: 60, secs: 8 });
    else yield* me.flyTo(1870, 480, { through: true, near: 60, secs: 9 });
    yield* me.land({ secs: 6 });
  }
}
