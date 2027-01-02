// Big wheels for the climb, the gun kept for the door, and never far from the front edge of the clear patch.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
const open = (me) => me.see().clear(1740, 830, 1800, 830);
/** To the right as fast as the patch allows. */
function* on(me, x, secs = 20) {
  for (const end = me.see().t + secs; me.see().t < end;) {
    const v = me.see();
    if (v.me.x > x) return;
    if (v.edge.right - v.me.x < 110) me.release('right'); else me.hold('right');
    yield* me.wait(0.15);
  }
}
export function* play(me) {
  yield* on(me, 1440);
  me.release();
  for (let i = 0; i < 4 && !open(me); i++) { yield* me.shootAt({ x: 1770, y: 830 }, { shots: 1, secs: 6 }); yield* me.wait(0.3); }
  yield* on(me, 2850);
  me.hold('right');
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3400, 6);
  yield* on(me, 5080, 40);
  me.release();
}
