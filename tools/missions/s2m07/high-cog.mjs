// Rest on the second pillar, then the line of the cans, and a little further up to the high cog.
export function* play(me) {
  yield* me.driveTo(420, { secs: 5, hops: false });
  yield* me.flyTo(480, 790, { secs: 4, near: 40, through: true });
  yield* me.flyTo(990, 780, { secs: 8, near: 55 });
  yield* me.land();
  yield* me.driveTo(1030, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 130, 10);
  yield* me.flyTo(1070, 740, { secs: 4, near: 40, through: true });
  yield* me.flyTo(1600, 740, { secs: 10, near: 60 });
  yield* me.land();
  yield* me.driveTo(1640, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 110, 12);
  yield* me.flyTo(1905, 715, { secs: 6, through: true, near: 35 });
  yield* me.flyTo(2400, 600, { secs: 8, through: true, near: 35 });
  yield* me.flyTo(2520, 500, { secs: 8, through: true, near: 30 });
  yield* me.flyTo(2830, 740, { secs: 8, near: 60 });
  yield* me.land();
  yield* me.driveTo(2870, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 150, 12);
  yield* me.flyTo(2910, 770, { secs: 4, near: 40, through: true });
  yield* me.flyTo(3170, 780, { secs: 8, near: 50, through: true });
  yield* me.flyTo(3430, 780, { secs: 8, near: 60 });
  yield* me.land();
  yield* me.driveTo(3530, { secs: 8 });
}
