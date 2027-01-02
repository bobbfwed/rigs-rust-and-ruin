// A ferry with a mast in front, and an arm that reaches over the far wall. For the cog up there.
export const build = (b) => {
  b.beam(-2, -2, -2, -3, 'steel'); b.beam(2, -2, 2, -3, 'steel'); b.beam(-2, -3, 2, -3, 'steel');
  b.beam(-2, -3, -7, -3, 'steel'); b.beam(-7, -3, -12, -3, 'steel'); b.beam(-2, 2, -7, 2, 'steel'); b.beam(-7, 2, -11, 2, 'steel');
  b.beam(-7, 2, -7, -3, 'steel'); b.beam(-11, 2, -12, -3, 'steel'); b.beam(-7, 2, -12, -3, 'steel'); b.beam(-2, 2, -7, -3, 'steel');
  b.part(2, 2, 'wheel'); b.part(-2, 2, 'wheel'); b.part(-7, 2, 'wheel'); b.part(-11, 2, 'wheel'); b.beam(2, 2, 7, 2, 'steel');
  b.beam(2, -3, 7, 2, 'steel'); b.beam(2, -3, 7, -3, 'steel'); b.beam(7, -3, 7, 2, 'steel'); b.part(7, 2, 'wheel'); b.beam(2, -3, 3, -10, 'steel');
  b.beam(7, -3, 3, -10, 'steel'); b.beam(7, -3, 7, -13, 'steel'); b.beam(3, -10, 7, -13, 'steel'); b.beam(3, -10, 5, -18, 'steel');
  b.beam(7, -13, 5, -18, 'steel'); b.beam(7, -13, 13, -17, 'steel'); b.beam(5, -18, 13, -17, 'cable');
};
export function* play(me) {
  me.hold('brace');
  yield* me.until((v) => (v.rig('Rider')?.x ?? 0) > me.see().me.left + 44, 30); yield* me.wait(1.5);
  me.release(); me.hold('right'); yield* me.until((v) => v.me.stuck, 30); me.release(); yield* me.wait(0.2); me.hold('brace'); yield* me.wait(12);
}
