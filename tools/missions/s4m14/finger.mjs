// A finger of timber, 120 long, in front of the Core for the cog at the back, and more stone behind for it: with the finger on the steel tower the whole rig tips forward.
export const build = (b) => {
  b.beam(-2, -2, -12, -2); b.beam(-2, 2, -7, 2); b.beam(-7, 2, -12, 2, 'steel'); b.beam(-2, -2, -7, 2); b.beam(-7, 2, -12, -2);
  b.beam(-12, -2, -12, 2, 'steel'); b.beam(-12, -2, -20, 4, 'steel'); b.beam(-12, 2, -20, 4, 'steel'); b.beam(-12, 2, -12, 12, 'steel');
  b.beam(-20, 4, -12, 12, 'steel'); b.beam(-12, 12, -12, 20, 'steel'); b.beam(-20, 4, -22, 13, 'steel'); b.beam(-12, 12, -22, 13);
  b.beam(-22, 13, -12, 20); b.beam(-22, 13, -22, 20); b.beam(-12, 20, -22, 20); b.part(-12, 20, 'wheel'); b.part(-22, 20, 'wheel');
  b.beam(-22, 13, -26, 13, 'stone'); b.beam(-22, 13, -26, 17, 'stone'); b.beam(-26, 13, -26, 17, 'stone'); b.beam(-22, 20, -26, 17, 'stone');
  b.beam(-26, 13, -29, 16, 'stone'); b.beam(-26, 17, -29, 16, 'stone'); b.beam(-22, 20, -26, 20, 'stone'); b.beam(-26, 17, -26, 20, 'stone');
  b.beam(2, -2, 14, 0); b.beam(2, 2, 14, 0);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1550, 20);
  me.release();
  // (Short of the flag: a little more.)
  for (let i = 0; i < 20; i++) { yield* me.wait(0.5); if (me.see().me.x < 1575) yield* me.tap('right', 0.2); }
}
