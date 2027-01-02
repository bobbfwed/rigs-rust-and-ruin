// A scattergun instead of the cannon, and each lamp from close below while the patch passes over it.
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); }); b.unpart(0, -5); b.part(0, -5, 'scatter', 45); };
const open = (me) => me.see().clear(1740, 830, 1800, 830);
function* on(me, x, secs = 20) {
  for (const end = me.see().t + secs; me.see().t < end;) {
    const v = me.see();
    if (v.me.x > x) return;
    if (v.edge.right - v.me.x < 110) me.release('right'); else me.hold('right');
    yield* me.wait(0.1);
  }
}
/** As long as the storm is so far behind. */
function* lamp(me, name, room) {
  me.release();
  while (!me.see().gone(name) && me.see().me.x - me.see().edge.left > room) { yield* me.shootAt(name, { shots: 1, secs: 4 }); yield* me.wait(0.1); }
}
export function* play(me) {
  yield* on(me, 1130);
  yield* lamp(me, 'lamp1', 250);
  yield* on(me, 1480);
  me.release();
  for (let i = 0; i < 5 && !open(me); i++) { yield* me.shootAt({ x: 1770, y: 830 }, { shots: 1, secs: 6 }); yield* me.wait(0.1); }
  yield* on(me, 2850);
  me.hold('right');
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3340, 6);
  yield* lamp(me, 'lamp2', 300);
  yield* on(me, 5080, 40);
  me.release();
}
