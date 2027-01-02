// A better engine on big wheels: what it gains on the flat pays for both cogs, the far end of the cave included. Without the engine the storm is there first.
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });b.tune('engine'); };
const open = (me) => me.see().clear(1740, 830, 1800, 830);
function* on(me, x, secs = 20) {
  for (const end = me.see().t + secs; me.see().t < end;) {
    const v = me.see();
    if (v.me.x > x) return;
    if (v.edge.right - v.me.x < 80) me.release('right'); else me.hold('right');
    yield* me.wait(0.1);
  }
}
export function* play(me) {
  me.hold('left');
  yield* me.until((v) => v.gone('cog1'), 5);
  me.release();
  yield* on(me, 1440);
  me.release();
  for (let i = 0; i < 4 && !open(me); i++) { yield* me.shootAt({ x: 1770, y: 830 }, { shots: 1, secs: 6 }); yield* me.wait(0.1); }
  yield* on(me, 3090);
  me.release();
  yield* me.until((v) => v.me.y > 700, 3);
  me.hold('left');
  yield* me.until((v) => v.gone('cog2'), 6);
  me.release();
  yield* on(me, 5080, 40);
  me.release();
}
