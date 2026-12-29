// Three guns do the lamps and the barricade from where it does not see that far; then the sleep, and the run.
export const build = (b) => { b.beam(2, -2, 4, -4); b.beam(2, 0, 4, -4); b.part(4, -4, 'cannon'); b.beam(-2, -2, -4, -4); b.beam(-2, 0, -4, -4); b.part(-4, -4, 'emp'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 330, 14); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 560, 3);  me.release();
  yield* me.wait(1);
  yield* me.driveTo(720);
  for (let i = 0; i < 6 && me.see().ground(1319, 600) < 785; i++) yield* me.shootAt({ x: 1315, y: 780 }, { shots: 1, angle: 16 });
  for (const n of ['lamp3', 'lamp1', 'lamp2']) yield* me.shootAt(n, { shots: 6, secs: 22 });
  const guns = me.see().me.guns;
  me.gun(guns); yield* me.wait(0.3);
  const at = { x: 1610, y: 510 };
  for (let i = 0; i < 4; i++) {
    yield* me.until((v) => v.me.ready >= 1, 9); yield* me.wait(i ? 6 : 2);
    yield* me.shootAt(at, { shots: 1 });
    const last = me.see().shots.at(-1);
    if (Math.hypot(last.x - at.x, last.y - at.y) < 85) break;
  }
  me.hold('right'); yield* me.until((v) => v.me.x > 2290, 30); me.release();
}
