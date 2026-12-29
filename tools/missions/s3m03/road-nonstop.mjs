// Four big wheels under steel legs, one volley at Customs without stopping for it, and over the pass.
export const build = (b) => { b.mirror((m) => { m.beam(2, 2, 3, 5, 'steel'); m.beam(5, 3, 3, 5, 'steel'); m.beam(5, 3, 7, 5, 'steel'); m.beam(3, 5, 7, 5, 'steel'); m.part(3, 5, 'bigwheel'); m.part(7, 5, 'bigwheel'); }); };
export function* play(me) {
  const go = function* () {
    me.hold('right');
    for (let i = 0; i < 100 && me.see().me.x < 2900; i++) { yield* me.wait(0.5); if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(1); } }
    me.release();
  };
  const fire = function* () { yield* me.until((v) => v.me.x > 1000, 9); yield* me.shootAt('Customs', { shots: 2, secs: 14 }); };
  yield* me.together(go(), fire());
}
