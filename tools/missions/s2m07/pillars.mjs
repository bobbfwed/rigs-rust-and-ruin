// From pillar to pillar with the rig as it is: over a can wherever one is on the way, a rest wherever the needle is low.
function* leg(me, x0, x1, y, fuel) {
  yield* me.until((v) => v.me.fuel >= fuel, 14);
  const v = me.see().me;
  // Up first, then across, and down as soon as there is ground below.
  const high = Math.min(v.y - 70, y);
  yield* me.flyTo(v.x + 40, high, { secs: 4, near: 40, through: true });
  yield* me.flyTo(x0 + 125, high, { secs: 10, near: 60 });
  yield* me.land();
  if (me.see().me.lying) { me.level(); yield* me.wait(1); }
  yield* me.driveTo(x1 - 70, { secs: 3, hops: false });
}
export function* play(me) {
  yield* me.driveTo(420, { secs: 5, hops: false });
  yield* leg(me, 870, 1110, 820, 100);
  yield* leg(me, 1480, 1720, 740, 130);
  yield* leg(me, 2090, 2330, 830, 130);
  yield* leg(me, 2700, 2940, 770, 130);
  yield* leg(me, 3330, 3570, 820, 130);
  yield* me.driveTo(3530, { secs: 8 });
}
