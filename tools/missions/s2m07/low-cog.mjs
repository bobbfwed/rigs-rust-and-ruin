// Straight to the low rock, and from there past the copper cog above the water.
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
  yield* me.flyTo(1890, 915, { secs: 5, near: 35, through: true });
  yield* leg(me, 3000, 750, 3150);
  yield* me.driveTo(3150, { secs: 8 });
}
