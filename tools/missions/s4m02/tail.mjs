// The truss of timber with a wheel on a cable from its very rear end, 170 long: in a gap it swings down. (Made for the cog deep in the last gap. A rig cog: a shorter cable does not get there, and a longer one still lies on the pier.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 8, 4); m.beam(2, -2, 8, 4); m.beam(2, -2, 12, -4); m.beam(8, 4, 12, -4);
    m.beam(8, 4, 16, 4); m.beam(12, -4, 16, 4); m.beam(12, -4, 20, -4); m.beam(16, 4, 20, -4);
    m.beam(16, 4, 23, 4); m.beam(20, -4, 23, 4); m.beam(20, -4, 27, -3); m.beam(23, 4, 27, -3);
    m.beam(23, 4, 30, 3); m.beam(27, -3, 30, 3);
    m.part(8, 4, 'wheel'); m.part(16, 4, 'wheel'); m.part(30, 3, 'wheel');
  });
  b.beam(-30, 3, -30, -14, 'cable'); b.part(-30, -14, 'wheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2400, 50);
  me.release();
}
