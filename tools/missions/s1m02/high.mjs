// Straight up from the island, for the cog over it; then a long rest, back to the far end, and over the second gap with a full needle.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 915, 20);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 1300, 4);
  me.release('right');
  for (let i = 0; i < 3 && !me.see().gone('cog2'); i++) {
    yield* me.driveTo(1450, { near: 15, hops: false });
    yield* me.until((v) => v.me.fuel >= 110, 15);
    yield* me.hop();
    yield* me.wait(1.2);
  }
  yield* me.driveTo(1390, { hops: false });
  yield* me.until((v) => v.me.fuel >= 150, 18);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1475, 5);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 1890, 4);
  yield* me.driveTo(2450, { secs: 25 });
}
