// Two scatterguns: they eat the fence, and then they settle it at arm's length, before he has fired often.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'scatter'));
export function* play(me) {
  yield* me.driveTo(1050);
  for (let i = 0; i < 9 && !me.see().clear(1100, 690, 1500, 690); i++) yield* me.shootAt({ x: 1192, y: 735 }, { shots: 1, secs: 6 });
  yield* me.driveTo(1560, { secs: 12, near: 40 });
  yield* me.shootAt('Neighbour', { shots: 20, secs: 60 });
}
