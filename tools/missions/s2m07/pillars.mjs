// From pillar to pillar, with a short rest on each.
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
  yield* leg(me, 830, 1110, 820, 100);
  yield* leg(me, 1430, 1720, 740, 145);
  yield* leg(me, 2040, 2330, 830, 145);
  yield* leg(me, 2640, 2940, 770, 145);
  yield* leg(me, 3270, 3600, 820, 145);
  yield* me.driveTo(3530, { secs: 8 });
}
