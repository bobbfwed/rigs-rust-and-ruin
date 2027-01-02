// The shortest run-up that still clears the stone, on a better engine, and a tank for a second hop on the far side: each of the three saves half a second, and all are needed.
export const build = (b) => { b.tune('engine'); b.part(0, -2, 'tank'); };
export function* play(me) {
  me.hold('left');
  yield* me.until((v) => v.me.x < 930, 15);
  me.release('left');
  me.hold('right');
  yield* me.until((v) => v.me.vx > 20, 3);
  me.hold('up');
  yield* me.until((v) => v.me.x > 980, 10);
  me.release('up');
  yield* me.until((v) => v.me.x > 1620 && v.me.onGround, 8);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
