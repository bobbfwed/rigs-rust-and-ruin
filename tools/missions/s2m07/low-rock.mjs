// Past the first pillar straight to the low rock, before it goes under: a short rest there, and over.
/** Over there above the ground, down onto it, and a little further on for the next run. */
function* leg(me, x, y, on) {
  yield* me.flyTo(x, y, { secs: 14, near: 60 });
  yield* me.land();
  if (me.see().me.lying) { me.level(); yield* me.wait(1); }
  yield* me.driveTo(on, { secs: 3, hops: false });
}
export function* play(me) {
  yield* me.driveTo(430, { secs: 4, hops: false });
  yield* leg(me, 1550, 900, 1700);
  yield* me.until((v) => v.me.fuel >= 145, 7);
  yield* leg(me, 3000, 750, 3150);
  yield* me.driveTo(3150, { secs: 8 });
}
