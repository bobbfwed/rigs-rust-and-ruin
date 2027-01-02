// For the time: three cannons and two scatterguns from the edge of the abyss, all at once. The flak has too much to shoot at, and the third or fourth volley ends it.
export const build = (b) => { b.part(2, -4, 'cannon'); b.part(-2, -4, 'cannon'); b.part(-4, -1, 'scatter'); b.part(4, -1, 'scatter'); };
export function* play(me) {
  me.hold('right'); yield* me.wait(0.2);
  while (me.see().me.x < 1060 && me.see().t < 14) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.8); } yield* me.wait(0.05); }
  yield* me.hop(100);
  while (me.see().me.x < 1540 - 70 && me.see().t < 16) yield* me.wait(0.05);
  me.release();
  yield* me.driveTo(1540, { secs: 2, hops: false });
  for (let n = 0; n < 60 && me.see().rig('Bastion'); n++) { yield* me.shootAt('Bastion', { shots: 1, secs: 6, angle: 20 }); yield* me.wait(0.05); }
}
