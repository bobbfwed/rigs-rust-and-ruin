// From pillar to pillar, and from the third one down toward the water with a full tank.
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
  yield* leg(me, 2020, 2330, 830, 145);
  yield* me.until((v) => v.me.fuel >= 158, 12);
  yield* me.flyTo(2380, 850, { secs: 4, near: 35, through: true });
  yield* me.flyTo(2440, 955, { secs: 5, near: 32 });
  yield* me.flyTo(2560, 760, { secs: 8, near: 50, through: true });
  yield* me.flyTo(2790, 750, { secs: 8, near: 55 });
  yield* down(me, 2870);
  yield* leg(me, 3270, 3600, 820, 145);
  yield* me.driveTo(3530, { secs: 8 });
}
