// A mast, and a full hop at the very end of the bridge: so the cog in the air is just in reach (without the mast: never; some later hop: no). Then from the ravine to the other one, and out on the far side.
export const build = (b) => { b.beam(-5, 4, -8, 4, 'steel'); b.beam(-5, -1, -8, 4, 'steel'); b.part(-8, 4, 'bigwheel'); b.part(9, 4, 'bigwheel'); b.beam(-2, -2, 0, -8); b.beam(2, -2, 0, -8); };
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
  me.hold('right');
  yield* me.until((v) => v.me.x > 1475, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.y > 700, 6);
  me.note(me.see().gone('cog2') ? 'got the high one' : 'missed the high one');
  me.release();
  yield* climb(me, 'left', (v) => v.gone('cog1'), 25);
  yield* climb(me, 'right', (v) => v.me.x > 2360, 50);
}
