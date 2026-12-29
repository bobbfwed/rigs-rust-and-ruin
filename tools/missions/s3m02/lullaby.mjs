// Over the pit, where it does not see that far yet: the barricade, then the sleep, and the road at one go.
export const build = (b) => { b.beam(-2, -2, -4, -4); b.beam(-2, 0, -4, -4); b.part(-4, -4, 'emp', 40); };
export function* play(me) {
  me.hold('right'); yield* me.until((v) => v.me.x > 130, 6); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 390, 3); me.release(); yield* me.wait(1);
  yield* me.driveTo(545);
  me.gun(1);
  for (let i = 0; i < 8 && !me.see().clear(950, 785, 1060, 785); i++) { yield* me.shootAt({ x: 1002, y: 775 }, { shots: 1, angle: 14 }); yield* me.wait(2.8); }
  me.gun(2);
  const at = { x: 1590, y: 505 };
  for (let i = 0; i < 5; i++) {
    yield* me.shootAt(at, { shots: 1, angle: 40 });
    const s = me.see().shots.at(-1);
    if (s && Math.hypot(s.x - at.x, s.y - at.y) < 60) break;
    yield* me.wait(6.4);
  }
  me.hold('right'); yield* me.until((v) => v.me.x > 970, 9); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2280, 20); me.release();
}
