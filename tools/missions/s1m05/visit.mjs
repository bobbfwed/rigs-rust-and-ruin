// Three scatterguns, and right up to it: past its first shells, up the slope, and there they all hit.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'scatter'); b.mirror((m) => m.part(2, -4, 'scatter')); };
export function* play(me) {
  yield* me.driveTo(2170, { secs: 25, near: 40 });
  yield* me.shootAt('Duck', { shots: 12, secs: 40 });
}
