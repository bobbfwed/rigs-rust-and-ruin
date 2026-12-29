// Under both walls along the floor, in a cart so low that it fits: its gun sits in front, and shoots the mines from afar. Into the air only for the eye.
export const build = (b) => { b.mirror((m) => m.part(2, 2, 'wheel')); b.part(2, 0, 'scatter', 0); b.part(0, 2, 'thruster'); b.part(-2, 0, 'tank'); };
export function* play(me) {
  me.auto(false);
  for (const [i, x] of [['mine3', 760], ['mine6', 1240]]) {
    yield* me.driveTo(x - 260, { hops: false });
    yield* me.shootAt(i, { shots: 8, secs: 25 });
  }
  yield* me.driveTo(1420, { hops: false });
  yield* me.until((v) => v.me.fuel > 260, 9);
  yield* me.flyTo(1570, 442, { near: 30 });
  yield* me.flyTo(1800, 442, { through: true });
  yield* me.flyTo(2630, 560);
  yield* me.land({ x: 2630 });
}
