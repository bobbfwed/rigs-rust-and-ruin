// Two scatterguns beside the cannon, a hop for the cog, and up close to every lamp: pellets hardly feel the wind, and nothing has to be ranged.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'scatter')); };
export function* play(me) {
  yield* me.driveTo(800);
  yield* me.shootAt('lamp1', { shots: 6, secs: 15 });
  yield* me.driveTo(1450);
  yield* me.hop(100);
  yield* me.wait(1.2);
  yield* me.driveTo(1690);
  yield* me.shootAt('lamp2', { shots: 6, secs: 15 });
  yield* me.driveTo(2600);
  yield* me.shootAt({ x: 2080, y: 255 }, { shots: 8, secs: 24 });
  yield* me.driveTo(2740);
  yield* me.shootAt('lamp4', { shots: 8, secs: 20 });
}
