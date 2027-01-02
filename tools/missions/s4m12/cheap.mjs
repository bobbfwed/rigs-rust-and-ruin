// Steel only beside the Core, in the lower chord and in the one slanting strut that carries it; everything else is timber. (Made for the money. A cliff: timber all over breaks at the hole, and with the struts any other way it costs 890 to 1350.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 13, 2, 'steel'); m.beam(2, -2, 13, 2, 'steel'); m.beam(13, 2, 24, 1);
    m.beam(2, -2, 13, -2); m.beam(13, -2, 24, 1); m.beam(13, 2, 13, -2);
    m.part(13, 2, 'wheel'); m.part(24, 1, 'wheel');
  });
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2420, 50);
  me.release();
}
