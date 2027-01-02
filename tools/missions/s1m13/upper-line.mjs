// The hole in the floor is jumped, not fallen into: big wheels, and a step of the engine for the run-up. It misses the clock by 1 to 2 s.
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); }); b.tune('engine'); };
/** Down the shaft: off the rim, off the first ledge, back off the second, and off the third. */
function* down(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 1000, 14);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('right'); me.hold('left');
  yield* me.until((v) => v.me.y > 1200, 6);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('left'); me.hold('right');
}
export function* play(me) {
  yield* down(me);
  yield* me.until((v) => v.me.x > 2085, 30);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4600, 60);
  me.release();
}
