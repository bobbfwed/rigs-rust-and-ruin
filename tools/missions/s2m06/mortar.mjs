// A mortar beside another: their holes are as wide as the rig. Through the roof, and drop in.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'mortar', 90); b.part(2, -4, 'mortar', 90); };
export function* play(me) {
  yield* me.driveTo(1440, { secs: 15 });
  yield* me.shootAt({ x: 1705, y: 620 }, { shots: 1, secs: 8, lob: true });
  yield* me.shootAt({ x: 1745, y: 620 }, { shots: 1, secs: 8, lob: true });
  yield* me.shootAt({ x: 1725, y: 640 }, { shots: 1, secs: 8, lob: true });
  for (let i = 0; i < 6; i++) {
    me.hold('right');
    yield* me.until((v) => v.me.y > 720 || (v.me.stuck && v.me.x > 1600), 5);
    if (me.see().me.y > 720) break;
    me.release();
    // It sits in its hole: up and back out of it, and once more on the edge that held it.
    me.hold('left');
    yield* me.hop(100);
    yield* me.until((v) => v.me.x < 1600, 2);
    me.release();
    yield* me.driveTo(1480, { secs: 4 });
    yield* me.shootAt({ x: 1705 + (i % 2) * 50, y: 640 }, { shots: 1, secs: 8, lob: true });
  }
  me.release();
}
