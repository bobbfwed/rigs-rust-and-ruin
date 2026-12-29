// Four big wheels under steel legs, one volley for Customs, and over the pass.
export const build = (b) => { b.mirror((m) => { m.beam(2, 2, 3, 5, "steel"); m.beam(5, 3, 3, 5, "steel"); m.beam(5, 3, 7, 5, "steel"); m.beam(3, 5, 7, 5, "steel"); m.part(3, 5, "bigwheel"); m.part(7, 5, "bigwheel"); }); };
export function* play(me) {
  yield* me.driveTo(1250);
  yield* me.shootAt('Customs', { shots: 4, secs: 40 });
  me.hold('right');
  for (let i = 0; i < 60 && me.see().me.x < 2900; i++) { yield* me.wait(1); if (me.see().me.stuck) yield* me.hop(100); }
  me.release();
}
