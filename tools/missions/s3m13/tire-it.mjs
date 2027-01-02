// From behind the second hill, where hardly a shell of its finds you: three cannons tire the flak and the dome, and after half a minute everything arrives.
export const build = (b) => { b.part(2, -4, 'cannon'); b.part(-2, -4, 'cannon');  };
export function* play(me) {
  me.hold('right'); yield* me.wait(0.2);
  while (me.see().me.x < 1110 && me.see().t < 14) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.8); } yield* me.wait(0.05); }
  me.release();
  yield* me.driveTo(1170, { secs: 2, hops: false });
  for (let n = 0; n < 60 && me.see().rig('Bastion'); n++) { yield* me.shootAt('Bastion', { shots: 1, secs: 6 }); yield* me.wait(0.05); }
}
