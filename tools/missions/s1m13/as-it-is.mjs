// The rig as it is: through the deep level, and a hop at each step, with a rest for the fuel.
function* down(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 1000, 14);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('right'); me.hold('left');
  yield* me.until((v) => v.me.y > 1200, 6);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('left'); me.hold('right');
}
/** Up to a step, waits for fuel, and over it. */
function* step(me, x) {
  yield* me.until((v) => v.me.x > x - 75 || v.me.stuck, 20);
  if (me.see().me.fuel < 100) { me.release('right'); yield* me.until((v) => v.me.fuel > 120, 15); me.hold('right'); }
  for (let i = 0; i < 4 && me.see().me.x < x + 20; i++) { yield* me.hop(100); yield* me.wait(1); if (me.see().me.x > x + 20) break; yield* me.until((v) => v.me.fuel > 105, 15); }
}
export function* play(me) {
  yield* down(me);
  yield* step(me, 3500); yield* step(me, 3800); yield* step(me, 4100);
  yield* me.until((v) => v.me.x > 4650, 60);
  me.release();
}
