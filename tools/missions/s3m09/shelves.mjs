// The rig without its plate, with two thrusters and two tanks: from shelf to shelf, with a rest and a can on each.
export const build = (b) => b.mirror((m) => { m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.part(2, 0, 'thruster'); m.part(2, -2, 'tank'); });
export function* play(me) {
  yield* me.driveTo(910, { secs: 6 });
  yield* me.flyTo(920, 1140, { near: 60 });
  yield* me.land({ x: 1150 });
  yield* me.driveTo(1300, { secs: 4 });
  yield* me.until((v) => v.t > 16, 12);
  // Off the shelf: out over the gap first, and straight up there.
  yield* me.driveTo(1090, { secs: 4 });
  yield* me.flyTo(960, 1090, { near: 60 });
  yield* me.flyTo(930, 680, { near: 70 });
  yield* me.land({ x: 1160 });
  yield* me.driveTo(1420, { secs: 5 });
  yield* me.until((v) => v.me.fuel > 380 || v.edge.floor < 900, 14);
  yield* me.driveTo(1120, { secs: 4 });
  yield* me.flyTo(930, 690, { near: 70 });
  yield* me.flyTo(890, 420, { near: 70 });
  yield* me.flyTo(930, 210, { near: 60 });
  yield* me.flyTo(1300, 210, { near: 60 });
  yield* me.land({ x: 1360 });
}
