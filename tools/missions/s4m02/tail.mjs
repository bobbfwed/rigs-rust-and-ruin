// The long truss with a tail: a cable from its rear end with a wheel on it. It trails on the road, and in a gap it swings down. (Made for the cog deep in the last gap. A cliff: nothing stiff gets past the piers.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 14, 3, 'steel'); m.beam(14, 3, 28, 1, 'steel');
    m.beam(2, -2, 8, -5, 'steel'); m.beam(8, -5, 21, -5, 'steel');
    m.beam(2, 2, 8, -5, 'steel'); m.beam(8, -5, 14, 3, 'steel'); m.beam(14, 3, 21, -5, 'steel'); m.beam(21, -5, 28, 1, 'steel');
    m.part(2, 2, 'wheel'); m.part(14, 3, 'wheel'); m.part(28, 1, 'wheel');
  });
  b.beam(-28, 1, -30, -12, 'cable'); b.part(-30, -12, 'wheel');
};
export function* play(me) {
  me.hold("right");
  yield* me.until((v) => v.me.x > 2400, 50);
  me.release();
}
