// Steel all over: a boom 120 long and 40 deep, on a tower with its rear wheel 140 behind the front one. The tower is heavy enough to hold the Core out without any other weight.
export const build = (b) => {
  b.beam(-2, -2, -12, -2, 'steel'); b.beam(-2, 2, -7, 2, 'steel'); b.beam(-7, 2, -12, 2, 'steel'); b.beam(-2, -2, -7, 2, 'steel');
  b.beam(-7, 2, -12, -2, 'steel'); b.beam(-12, -2, -12, 2, 'steel'); b.beam(-12, -2, -24, 4, 'steel'); b.beam(-12, 2, -24, 4, 'steel');
  b.beam(-12, 2, -12, 12, 'steel'); b.beam(-12, 12, -12, 20, 'steel'); b.beam(-24, 4, -12, 12, 'steel'); b.beam(-24, 4, -26, 13, 'steel');
  b.beam(-12, 12, -26, 13, 'steel'); b.beam(-26, 13, -12, 20, 'steel'); b.beam(-26, 13, -26, 20, 'steel'); b.beam(-12, 20, -26, 20, 'steel');
  b.part(-12, 20, 'wheel'); b.part(-26, 20, 'wheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1550, 20);
  me.release();
  // (Short of the flag: a little more.)
  for (let i = 0; i < 20; i++) { yield* me.wait(0.5); if (me.see().me.x < 1575) yield* me.tap('right', 0.2); }
}
