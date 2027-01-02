// For the money: one scattergun (80) at the edge of the abyss. Its pellets are as good as shells for tiring the flak; then it is who lasts longer.
export const build = (b) => { b.part(2, -4, 'scatter');  };
export function* play(me) {
  me.hold('right'); yield* me.wait(0.2);
  while (me.see().me.x < 1060 && me.see().t < 14) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.8); } yield* me.wait(0.05); }
  yield* me.hop(100);
  while (me.see().me.x < 1540 - 70 && me.see().t < 16) yield* me.wait(0.05);
  me.release();
  yield* me.driveTo(1540, { secs: 2, hops: false });
  for (let n = 0; n < 60 && me.see().rig('Bastion'); n++) { yield* me.shootAt('Bastion', { shots: 1, secs: 6, angle: 20 }); yield* me.wait(0.05); }
}
