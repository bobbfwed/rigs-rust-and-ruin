// With the patch as far as the foot of the climb, then ahead of it through the storm: big wheels, a better engine, and a whole rig, which lasts about ten seconds out there.
export const build = (b) => {
  b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
  b.tune('engine');
};
const LEAVE = 22;
const open = (me) => me.see().clear(1740, 830, 1800, 830);
function* on(me, x, secs = 20) {
  for (const end = me.see().t + secs; me.see().t < end;) {
    const v = me.see();
    if (v.me.x > x) return;
    if (v.t < LEAVE && v.edge.right - v.me.x < 80) me.release('right'); else me.hold('right');
    yield* me.wait(0.1);
  }
}
export function* play(me) {
  yield* on(me, 1440);
  me.release();
  for (let i = 0; i < 4 && !open(me); i++) { yield* me.shootAt({ x: 1770, y: 830 }, { shots: 1, secs: 6 }); yield* me.wait(0.1); }
  yield* on(me, 2850);
  me.hold('right');
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3350, 4);
  yield* on(me, 5040, 40);
  me.release();
}
