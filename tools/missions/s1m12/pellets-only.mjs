// For the glass: no cannon at all, whose blast breaks it. Three scatterguns fire from behind, past the mast, and a little above the lamp.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'scatter'); b.mirror((m) => m.part(2, -4, 'scatter')); };
export function* play(me) {
  yield* me.driveTo(800);
  yield* me.shootAt('lamp1', { shots: 6, secs: 15 });
  yield* me.driveTo(1690);
  yield* me.shootAt('lamp2', { shots: 6, secs: 15 });
  yield* me.driveTo(2640);
  yield* me.shootAt('lamp4', { shots: 8, secs: 20 });
  for (let i = 0; i < 9 && !me.see().gone('lamp3'); i++) yield* me.shootAt({ x: 2080, y: 250 }, { shots: 1, secs: 8 });
}
