// The cheap truss with one loose beam under its belly. On the road it trails, and over the hole it falls down and takes the cog. (Nothing stiff gets past the edges.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 13, 2, 'steel'); m.beam(2, -2, 13, 2, 'steel'); m.beam(13, 2, 24, 1);
    m.beam(2, -2, 13, -2); m.beam(13, -2, 24, 1); m.beam(13, 2, 13, -2);
    m.part(13, 2, 'wheel'); m.part(24, 1, 'wheel');
  });
  b.beam(-2, 2, -10, 3);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2420, 50);
  me.release();
}
