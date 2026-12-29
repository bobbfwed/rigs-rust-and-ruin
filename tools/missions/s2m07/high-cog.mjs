// The same way, and with the tank just filled on up to the brass cog.
/** Over there above the ground, down onto it, and a little further on for the next run. */
function* leg(me, x, y, on) {
  yield* me.flyTo(x, y, { secs: 14, near: 60 });
  yield* me.land();
  if (me.see().me.lying) { me.level(); yield* me.wait(1); }
  yield* me.driveTo(on, { secs: 3, hops: false });
}
export function* play(me) {
  yield* me.driveTo(430, { secs: 4, hops: false });
  yield* leg(me, 880, 780, 980);
  yield* me.until((v) => v.me.fuel >= 154, 9);
  yield* me.flyTo(1560, 700, { secs: 10, through: true, near: 80 });
  yield* me.flyTo(1860, 630, { secs: 6, through: true, near: 32 });
  yield* me.flyTo(2000, 500, { secs: 6, through: true, near: 32 });
  yield* leg(me, 3000, 750, 3150);
  yield* me.driveTo(3150, { secs: 8 });
}
