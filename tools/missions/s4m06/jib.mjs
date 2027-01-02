// For the far cog (made for it, a cliff): a timber jib 21 long in front, and three stones more behind. Without them it tips over.
export const build = (b) => {
  b.beam(2, 2, 9, 2, 'timber'); b.beam(2, -2, 9, -3, 'timber'); b.beam(9, 2, 9, -3, 'timber'); b.beam(2, -2, 9, 2, 'timber');
  b.beam(9, 2, 16, 1, 'timber'); b.beam(9, -3, 16, 1, 'timber'); b.beam(16, 1, 23, 0, 'timber'); b.beam(9, -3, 23, 0, 'cable');
  b.beam(-2, 2, -12, 2, 'steel'); b.beam(-12, 2, -20, 5, 'steel'); b.beam(-20, 5, -22, 14, 'steel'); b.beam(-22, 14, -29, 22, 'steel');
  b.beam(-2, -2, -12, 2, 'steel'); b.beam(-12, 2, -12, -4, 'steel'); b.beam(-2, -2, -12, -4, 'steel'); b.beam(-12, 2, -12, 12, 'steel');
  b.beam(-12, -4, -20, 5, 'steel'); b.beam(-12, 12, -20, 5, 'steel'); b.beam(-12, 12, -22, 14, 'steel'); b.beam(-12, 12, -13, 22, 'steel');
  b.beam(-22, 14, -13, 22, 'steel'); b.beam(-13, 22, -21, 22, 'steel'); b.beam(-21, 22, -29, 22, 'steel'); b.beam(-29, 22, -30, 18, 'stone');
  b.beam(-22, 14, -26, 17, 'stone'); b.beam(-26, 17, -30, 18, 'stone'); b.beam(-29, 22, -26, 17, 'stone'); b.beam(-30, 18, -28, 14, 'stone');
  b.beam(-26, 17, -28, 14, 'stone'); b.beam(-22, 14, -28, 14, 'stone');
  b.part(-13, 22, 'wheel'); b.part(-29, 22, 'wheel');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 1255, 20); me.release(); yield* me.wait(1.5); for (let i = 0; i < 40; i++) { const x = me.see().me.x; if (x < 1312) yield* me.tap('right', 0.3); yield* me.wait(0.9); } }
