// From the second pillar along the cans in the air, and a little further up to the high cog.
/** Up first, then across at that height, and down as soon as there is ground below; then a little further on, for the next run. */
function* leg(me, x0, x1, y, fuel) {
  yield* me.until((v) => v.me.fuel >= fuel, 10);
  const v = me.see().me, high = Math.min(v.y - 70, y);
  yield* me.flyTo(v.x + 40, high, { secs: 4, near: 40, through: true });
  yield* me.flyTo(x0 + 135, high, { secs: 10, near: 60 });
  yield* down(me, x1 - 70);
}
function* down(me, x) {
  yield* me.land();
  if (me.see().me.lying) { me.level(); yield* me.wait(1); }
  yield* me.driveTo(x, { secs: 3, hops: false });
}
export function* play(me) {
  yield* me.driveTo(420, { secs: 5, hops: false });
  yield* leg(me, 790, 1110, 820, 100);
  yield* leg(me, 1395, 1720, 740, 145);
  yield* me.until((v) => v.me.fuel >= 140, 12);
  yield* me.flyTo(me.see().me.x + 40, 740, { secs: 4, near: 40, through: true });
  yield* me.flyTo(1905, 715, { secs: 6, through: true, near: 35 });
  yield* me.flyTo(2400, 600, { secs: 8, through: true, near: 35 });
  yield* me.flyTo(2520, 500, { secs: 8, through: true, near: 30 });
  yield* me.flyTo(2800, 750, { secs: 8, near: 60 });
  yield* down(me, 2870);
  yield* leg(me, 3270, 3600, 820, 145);
  yield* me.driveTo(3530, { secs: 8 });
}
