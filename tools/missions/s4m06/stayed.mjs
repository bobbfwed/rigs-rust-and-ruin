// A light timber arm, held up by cables, on a steel mast with a stone at the end of its foot.
export const build = (b) => {
  b.beam(-2, 2, -7, 2, 'timber'); b.beam(-7, 2, -12, 2, 'timber'); b.beam(-12, 2, -18, 8, 'steel'); b.beam(-18, 8, -12, 9, 'timber');
  b.beam(-12, 9, -18, 15, 'steel'); b.beam(-18, 15, -12, 16, 'timber'); b.beam(-18, 15, -24, 16, 'steel'); b.beam(-24, 16, -21, 22, 'steel');
  b.beam(-18, 8, -18, 15, 'steel'); b.beam(-18, 8, -24, 16, 'steel'); b.beam(-2, -2, -7, 2, 'timber'); b.beam(-2, -2, -7, -3, 'timber');
  b.beam(-7, 2, -7, -3, 'timber'); b.beam(-7, 2, -12, -5, 'timber'); b.beam(-7, -3, -12, -5, 'timber'); b.beam(-12, 2, -12, -5, 'steel');
  b.beam(-12, 2, -12, 9, 'steel'); b.beam(-12, 9, -12, 16, 'steel'); b.beam(-12, 16, -13, 22, 'steel'); b.beam(-13, 22, -21, 22, 'steel');
  b.beam(-21, 22, -29, 22, 'steel'); b.beam(-12, -5, -18, 8, 'cable'); b.beam(-18, 15, -13, 22, 'steel'); b.beam(-18, 15, -21, 22, 'timber');
  b.beam(-24, 16, -29, 22, 'steel'); b.beam(-12, -5, -24, 16, 'cable'); b.beam(-29, 22, -30, 17, 'steel'); b.beam(-24, 16, -30, 17, 'steel');
  b.beam(-24, 16, -27, 19, 'stone'); b.beam(-29, 22, -27, 19, 'stone'); b.beam(-30, 17, -27, 19, 'stone'); b.beam(-21, 22, -25, 20, 'stone');
  b.beam(-24, 16, -25, 20, 'stone'); b.beam(-29, 22, -25, 20, 'stone');
  b.part(-13, 22, 'wheel'); b.part(-29, 22, 'wheel');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 1255, 20); me.release(); yield* me.wait(1.5); for (let i = 0; i < 40; i++) { const x = me.see().me.x; if (x < 1312) yield* me.tap('right', 0.3); yield* me.wait(0.9); } }
