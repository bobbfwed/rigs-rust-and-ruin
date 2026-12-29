// The line of the cans: one rest on the first pillar, then along the cans in the air, high over the third pillar.
export function* play(me) {
  yield* me.driveTo(420, { secs: 5, hops: false });
  yield* me.flyTo(480, 790, { secs: 4, near: 40, through: true });
  yield* me.flyTo(990, 780, { secs: 8, near: 55 });
  yield* me.land();
  yield* me.driveTo(990, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 145, 10);
  yield* me.flyTo(1030, 760, { secs: 4, near: 40, through: true });
  yield* me.flyTo(1500, 720, { secs: 6, through: true, near: 60 });
  yield* me.flyTo(1905, 720, { secs: 6, through: true, near: 35 });
  yield* me.flyTo(2400, 600, { secs: 8, through: true, near: 35 });
  yield* me.flyTo(2830, 740, { secs: 8, near: 60 });
  yield* me.land();
  yield* me.driveTo(2850, { secs: 3, hops: false });
  yield* me.until((v) => v.me.fuel >= 120, 10);
  yield* me.flyTo(2890, 740, { secs: 4, near: 40, through: true });
  yield* me.flyTo(3480, 780, { secs: 8, near: 60 });
  yield* me.land();
  yield* me.driveTo(3530, { secs: 8 });
}
