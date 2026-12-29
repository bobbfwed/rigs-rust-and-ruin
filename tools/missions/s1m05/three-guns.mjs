// Two more cannons on joints that are there already: three shells at a time.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1080, 12);
  me.release('right');
  me.aim(42, 78);
  yield* me.wait(0.4);
  yield* me.shootAt('Duck', { shots: 20, secs: 50 });
}
