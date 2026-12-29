// The low cart with two tanks: up to the cog between the walls and down again, through the eye, and a dip behind the needle for the other one.
export const build = (b) => { b.mirror((m) => m.part(2, 2, 'wheel')); b.part(2, 0, 'scatter', 0); b.part(0, 2, 'thruster'); b.part(-2, 0, 'tank'); b.part(-2, -2, 'tank'); };
export function* play(me) {
  me.auto(false);
  const clear = function* (mine, x) { yield* me.driveTo(x - 260, { hops: false }); yield* me.shootAt(mine, { shots: 8, secs: 25 }); };
  yield* clear('mine3', 760);
  yield* me.driveTo(1000, { hops: false });
  yield* me.flyTo(1000, 490, { through: true });
  yield* me.land({ x: 980 });
  yield* clear('mine6', 1240);
  yield* me.driveTo(1420, { hops: false });
  yield* me.until((v) => v.me.fuel > 340, 14);
  yield* me.flyTo(1570, 442, { near: 30 });
  yield* me.flyTo(1800, 442, { through: true });
  yield* me.flyTo(1860, 800, { through: true });
  yield* me.flyTo(1940, 580, { through: true });
  yield* me.flyTo(2540, 560, { through: true });
  yield* me.land();
}
