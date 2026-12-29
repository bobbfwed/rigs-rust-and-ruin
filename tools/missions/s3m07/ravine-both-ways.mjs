// Down into the ravine, first up the side one came from, below the bridge, to the cog; then up the other side.
export const build = (b) => b.mirror((m) => { m.beam(5, 4, 8, 4, 'steel'); m.beam(5, -1, 8, 4, 'steel'); m.part(8, 4, 'track'); });
function* climb(me, key, there, secs) {
  const end = me.see().t + secs;
  me.hold(key);
  while (me.see().t < end && !there(me.see())) {
    yield* me.wait(0.2);
    if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(1.5); }
  }
  me.release(key);
}
export function* play(me) {
  yield* me.driveTo(1450);
  yield* me.shootAt('mine2', { shots: 3, secs: 14 });
  yield* climb(me, 'right', (v) => v.me.y > 850, 12);
  yield* climb(me, 'left', (v) => v.gone('cog1'), 22);
  yield* climb(me, 'right', (v) => v.me.x > 2360, 50);
}
