// The armoured rig as it is, with two thrusters and two tanks: from shelf to shelf, with a rest and a can on each.
export const build = (b) => b.mirror((m) => { m.part(2, 0, 'thruster'); m.part(2, -2, 'tank'); });
/** Off a shelf on the right: out over the gap first, and straight up there. */
function* leave(me) { yield* me.driveTo(1090, { secs: 4 }); }
export function* play(me) {
  yield* me.driveTo(910, { secs: 6 });
  yield* me.flyTo(920, 1140, { near: 60 });
  yield* me.land({ x: 1150 });
  yield* me.driveTo(1300, { secs: 4 });
  yield* me.until((v) => v.t > 19, 12);
  yield* leave(me);
  yield* me.flyTo(950, 1090, { near: 60 });
  yield* me.flyTo(920, 690, { near: 70 });
  yield* me.land({ x: 1150 });
  yield* me.driveTo(1450, { secs: 5 });
  yield* me.until((v) => v.me.fuel > 300 || v.edge.floor < 850, 14);
  yield* leave(me);
  yield* me.  yield* me.flyTo(950, 720, { through: true });
  yield* me.flyTo(810, 640, { through: true, near: 50 });
  yield* me.flyTo(890, 420, { through: true, near: 50 });
  yield* me.flyTo(930, 210, { near: 60 });
  yield* me.flyTo(1300, 220, { near: 60 });
  yield* me.land({ x: 1360 });
}
