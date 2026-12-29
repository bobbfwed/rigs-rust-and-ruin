// Two more cannons on joints that are there already: three shells at a time.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(1560);
  yield* me.shootAt('Duck', { shots: 20, secs: 60 });
}
