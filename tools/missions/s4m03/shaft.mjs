// The flat rig again. Under the shaft it stops and hops, for the cog up there.
export const build = (b) => {
  // (Whatever hangs on nothing any more comes off too, and its howitzers lie in stock.)
  b.cut(-2, -2, 2, -6); b.cut(-2, -2, -2, -6); b.cut(2, -2, 2, -6);
  for (const m of [1, -1]) {
    b.part(2 * m, 2, 'wheel'); b.part(2 * m, 0, 'howitzer', m > 0 ? 0 : 180);
    b.beam(2 * m, -2, 5 * m, 0, 'steel'); b.beam(2 * m, 2, 5 * m, 0, 'steel'); b.beam(2 * m, 2, 6 * m, 2, 'steel'); b.beam(5 * m, 0, 6 * m, 2, 'steel');
    b.part(5 * m, 0, 'howitzer', m > 0 ? 0 : 180); b.part(6 * m, 2, 'wheel');
  }
  b.part(0, 2, 'howitzer', 0); b.part(0, -2, 'howitzer', 0);
};
export function* play(me) {
  me.hold('right'); yield* me.until((v) => v.me.x > 1560, 30); me.hold('left'); yield* me.wait(0.35); me.release(); yield* me.wait(0.5);
  for (let i = 0; i < 4 && !me.see().gone('cog1'); i++) { const v = me.see().me; me.note('x ' + Math.round(v.x)); if (v.x < 1590) yield* me.tap('right', 0.15); if (v.x > 1630) yield* me.tap('left', 0.15); yield* me.hop(100); yield* me.wait(2); }
  me.hold('right'); yield* me.until((v) => v.me.x > 2560, 40); me.release(); yield* me.wait(3);
}
