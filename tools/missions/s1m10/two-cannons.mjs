// Two more cannons, and no way for nothing: the needle in passing, then the rim.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(1300);
  yield* me.shootAt('Rock', { shots: 8, secs: 30 });
  yield* me.driveTo(2790, { secs: 25 });
  yield* me.shootAt('Hard Place', { shots: 12, secs: 40, angle: -25 });
}
