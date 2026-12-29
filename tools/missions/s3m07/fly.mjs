// Three thrusters and a tank carry the cargo over in four seconds, below the mines, before the gun on the hill has got its range.
export const build = (b) => { b.mirror((m) => m.part(2, 0, 'thruster')); b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); };
export function* play(me) {
  yield* me.driveTo(1570);
  yield* me.flyTo(1720, 535, { through: true });
  yield* me.flyTo(2060, 510, { through: true });
  yield* me.land({ x: 2120 });
  if (me.see().me.y > 640) yield* me.wait(8);
  me.hold('right');
  yield* me.until((v) => v.me.x > 2360, 12);
  me.release();
}
