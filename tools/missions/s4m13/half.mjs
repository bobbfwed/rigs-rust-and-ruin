// Half a ferry: the deck is only behind the Core, eight beams in all. For the money cog.
export const build = (b) => {
  b.beam(-2, -2, -7, -3, 'steel'); b.beam(-7, -3, -12, -3, 'steel'); b.beam(-2, 2, -7, 2, 'steel'); b.beam(-7, 2, -11, 2, 'steel');
  b.beam(-7, 2, -7, -3, 'steel'); b.beam(-11, 2, -12, -3, 'steel'); b.beam(-7, 2, -12, -3, 'steel'); b.beam(-2, 2, -7, -3, 'steel');
  b.part(2, 2, 'wheel'); b.part(-2, 2, 'wheel'); b.part(-7, 2, 'wheel'); b.part(-11, 2, 'wheel');
};
export function* play(me) {
  me.hold('brace');
  yield* me.until((v) => (v.rig('Rider')?.x ?? 0) > me.see().me.left + 44, 30); yield* me.wait(1.5);
  me.release(); me.hold('right'); yield* me.until((v) => v.me.stuck || v.me.right > 1898, 30); me.release(); yield* me.wait(0.2); me.hold('brace'); yield* me.wait(12);
}
