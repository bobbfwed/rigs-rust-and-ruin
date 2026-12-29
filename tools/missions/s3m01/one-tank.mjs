// Small and light: the Core, one thruster, one tank. A rest on the floor, and the can, before the last climb.
export const build = (b) => { b.part(0, 2, 'thruster'); b.part(0,-2,"tank"); };
export function* play(me) {
  const gate = function* (x, y) { yield* me.flyTo(x - 130, y, { near: 30 }); yield* me.flyTo(x + 100, y, { through: true }); };
  yield* gate(760, 905);
  yield* gate(1240, 665);
  if (me.see().me.fuel < 260) { yield* me.land({ x: 1420 }); yield* me.until((v) => v.me.fuel > 270, 19); }
  yield* gate(1700, 442);
  yield* me.flyTo(2630, 560);
  yield* me.land({ x: 2630 });
}
