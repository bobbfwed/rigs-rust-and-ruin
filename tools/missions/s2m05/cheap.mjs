// A short boom of timber takes the one mine in the low stretch, and over all others one hops: they lie where the roof is high enough for it.
export const build = (b) => {
  b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(0, -5, -2, -4); m.cut(-2, -4, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.beam(4, 3, 9, 3); b.beam(4, -1, 9, 3);
};
/** Over something at x: from far enough back, with enough fuel, and off the ground well before it. */
function* over(me, x, far, early) {
  yield* me.driveTo(Math.max(200, x - early - 110), { secs: 12, hops: false });
  yield* me.until((v) => v.me.fuel > 108, 12);
  me.hold('right');
  yield* me.until((v) => v.me.x > x - early, 4);
  yield* me.hop(100);
  yield* me.until((v) => (v.me.onGround && v.me.x > far) || v.me.y > 800, 3);
  me.release('right');
}
export function* play(me) {
  yield* over(me, 640, 660, 350);
  yield* over(me, 1210, 1220, 350);
  yield* over(me, 2200, 2220, 320);
  yield* me.driveTo(2850, { secs: 20, hops: false });
}
