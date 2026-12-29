// One rest on the first pillar, over the second along the can to the third, and from there down for the low cog with a full tank.
export function* play(me) {
  yield* me.driveTo(420, { secs: 5, hops: false });
  yield* me.flyTo(480, 790, { secs: 4, near: 40, through: true });
  yield* me.flyTo(990, 780, { secs: 8, near: 55 });
  yield* me.land();
  yield* me.driveTo(1000, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 145, 10);
  yield* me.flyTo(1030, 760, { secs: 4, near: 40, through: true });
  yield* me.flyTo(1500, 720, { secs: 6, through: true, near: 60 });
  yield* me.flyTo(1905, 720, { secs: 6, through: true, near: 35 });
  yield* me.flyTo(2210, 800, { secs: 8, near: 55 });
  yield* me.land();
  yield* me.driveTo(2270, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 158, 20);
  yield* me.flyTo(2390, 850, { secs: 4, near: 35, through: true });
  yield* me.flyTo(2440, 955, { secs: 5, near: 32 });
  yield* me.flyTo(2600, 760, { secs: 8, near: 50, through: true });
  yield* me.flyTo(2830, 750, { secs: 8, near: 55 });
  yield* me.land();
  yield* me.driveTo(2870, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 120, 10);
  yield* me.flyTo(2890, 740, { secs: 4, near: 40, through: true });
  yield* me.flyTo(3480, 780, { secs: 8, near: 60 });
  yield* me.land();
  yield* me.driveTo(3530, { secs: 8 });
}
