// Ahead of the friend with the gun it came with, and a shell for every mine before the friend gets there. Who never stops is hardly hit.
export function* play(me) {
  for (const [mine, x] of [['mine1', 660], ['mine2', 1130], ['mine3', 1580], ['mine4', 2030]]) {
    yield* me.driveTo(x, { secs: 6, near: 40 });
    yield* me.shootAt(mine, { shots: 6, secs: 20 });
  }
  me.hold('right');
  yield* me.until((v) => v.me.x > 3300, 20);
  me.release();
  yield* me.driveTo(3540, { secs: 6 });
}
