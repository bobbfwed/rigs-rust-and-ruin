// One big wheel behind is grip enough: off the end of the bridge, and up the far side.
export const build = (b) => { b.beam(-5, 4, -8, 4, 'steel'); b.beam(-5, -1, -8, 4, 'steel'); b.part(-8, 4, 'bigwheel'); };
function* climb(me, key, there, secs) {
  const end = me.see().t + secs;
  me.hold(key);
  while (me.see().t < end && !there(me.see())) {
    yield* me.wait(0.2);
    if (me.see().me.stuck) { yield* me.until((v) => v.me.fuel > 100, 6); yield* me.hop(100); yield* me.wait(1.2); }
  }
  me.release(key);
}
export function* play(me) { yield* climb(me, 'right', (v) => v.me.x > 2360, 85); }
