// The roof held from below, and a mast of timber in front of it for the cog in the second shaft.
export const build = (b) => {
  b.part(2, 2, 'track'); b.beam(-2, 2, -12, 3, 'steel'); b.beam(-2, -2, -12, 3, 'steel'); b.part(-12, 3, 'track');
  b.beam(-2, -2, -11, -7, 'steel'); b.beam(-12, 3, -11, -7, 'steel'); b.beam(-12, 3, -17, -4, 'steel'); b.beam(-11, -7, -17, -4, 'steel');
  b.beam(-11, -7, -15, -8, 'plate'); b.beam(-15, -8, -19, -8, 'plate'); b.beam(-19, -8, -22, -8, 'plate'); b.beam(-22, -8, -26, -8, 'plate'); b.beam(-26, -8, -30, -8, 'plate');
  for (const x of [-15, -19, -22, -26]) b.beam(-17, -4, x, -8, 'steel');
  b.beam(-11, -7, -7, -12, 'timber'); b.beam(-2, -2, -7, -12, 'timber');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 3720, 60); me.release(); yield* me.wait(30); }
