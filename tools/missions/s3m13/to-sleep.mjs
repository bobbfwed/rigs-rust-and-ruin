// From the edge of the abyss: a pulse in the middle of each volley puts dome, flak and guns to sleep for six seconds, and the next volley goes home.
export const build = (b) => { b.part(2, -4, 'cannon'); b.part(-2, -4, 'cannon'); b.part(4, -1, 'emp'); };
export function* play(me) {
  me.hold('right'); yield* me.wait(0.2);
  while (me.see().me.x < 1060 && me.see().t < 14) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.8); } yield* me.wait(0.05); }
  yield* me.hop(100);
  while (me.see().me.x < 1470 && me.see().t < 16) yield* me.wait(0.05);
  me.release();
  yield* me.driveTo(1540, { secs: 2, hops: false });
  let pulse = 0;
  for (let n = 0; n < 60 && me.see().rig('Bastion'); n++) {
    const t = me.see().t;
    if (t - pulse > 8.2) { yield* me.until((v) => v.me.ready === 1, 3); pulse = me.see().t; }
    yield* me.shootAt('Bastion', { shots: 1, secs: 6, angle: 20 }); yield* me.wait(0.05);
  }
}
