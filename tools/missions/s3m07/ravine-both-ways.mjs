// Down into the ravine, first up the side one came from, below the bridge, to the cog; then up the other side.
export const build = (b) => { b.beam(-5, 4, -8, 4, 'steel'); b.beam(-5, -1, -8, 4, 'steel'); b.part(-8, 4, 'bigwheel'); b.part(12, 4, 'bigwheel'); };
function* climb(me, key, there, secs) {
  const end = me.see().t + secs;
  me.hold(key);
  while (me.see().t < end && !there(me.see())) {
    yield* me.wait(0.2);
    if (me.see().me.stuck) { yield* me.until((v) => v.me.fuel > 100, 6); yield* me.hop(100); yield* me.wait(1.2); }
  }
  me.release(key);
}
export function* play(me) {
  yield* climb(me, 'right', (v) => v.me.y > 950, 20);
  yield* climb(me, 'left', (v) => v.gone('cog1'), 25);
  yield* climb(me, 'right', (v) => v.me.x > 2360, 50);
}
