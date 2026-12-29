// While it gnaws at its Bone: three cannons from just out of its interest, first the lamp behind the heads (what is in the way falls), then the barricade; and along the road in a pause.
export const build = (b) => { b.beam(2, -2, 4, -4); b.beam(2, 0, 4, -4); b.part(4, -4, 'cannon'); b.beam(-2, -2, -4, -4); b.beam(-2, 0, -4, -4); b.part(-4, -4, 'cannon'); };
export function* play(me) {
  const shells = (v) => v.shells.filter((s) => !s.mine).length;
  me.hold('right'); yield* me.until((v) => v.me.x > 130, 6); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 390, 3); me.release(); yield* me.wait(1);
  yield* me.driveTo(545);
  yield* me.shootAt('lamp1', { shots: 14, secs: 58, angle: 42 });
  for (let i = 0; i < 5 && !me.see().clear(950, 785, 1060, 785); i++) yield* me.shootAt({ x: 1002, y: 775 }, { shots: 1, angle: 14 });
  yield* me.driveTo(700);
  yield* me.until((v) => shells(v) >= 2, 6);
  me.hold('right'); yield* me.until((v) => v.me.x > 970, 9); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2280, 20); me.release();
}
