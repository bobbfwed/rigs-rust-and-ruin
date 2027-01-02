// A crane: the gun sits at the end of a boom that goes through the slit, and a cable holds the boom from behind. (Made for the lamp at the far end of the yard. A cliff: no pellet from outside the wall gets there.)
export const build = (b) => {
  // feet
  b.beam(2, 2, 7, 3, 'steel'); b.beam(2, -2, 7, 3, 'steel'); b.part(7, 3, 'wheel');
  b.beam(-2, 2, -8, 3, 'steel'); b.beam(-2, -2, -8, 3, 'steel'); b.part(-8, 3, 'wheel');
  // mast
  b.beam(-2, -2, -2, -9); b.beam(2, -2, 2, -9); b.beam(2, -2, -2, -9); b.beam(-2, -9, 2, -9);
  b.beam(-2, -9, -1, -16); b.beam(2, -9, 2, -16); b.beam(2, -9, -1, -16); b.beam(-1, -16, 2, -16);
  b.beam(-1, -16, 0, -23); b.beam(2, -16, 3, -23); b.beam(2, -16, 0, -23); b.beam(0, -23, 3, -23);
  b.beam(0, -23, 1, -30); b.beam(3, -23, 1, -30); b.beam(3, -23, 5, -30); b.beam(1, -30, 5, -30); 
  // boom
  b.beam(5, -30, 12, -30); b.beam(12, -30, 19, -30); b.beam(19, -30, 25, -30); b.beam(1, -30, 4, -37); b.beam(4, -37, 5, -30); b.beam(4, -37, 12, -30, 'cable'); b.beam(4, -37, 19, -30, 'cable'); b.beam(4, -37, 25, -30, 'cable');
  // stay
  b.beam(4, -37, -8, 3, 'cable'); b.beam(1, -30, -8, 3, 'cable');
  b.part(25, -30, 'scatter', 0);
};
export function* play(me) {
  me.hold('right'); yield* me.until((v) => v.me.stuck || v.me.x > 1125, 20); me.release();
  yield* me.wait(1);
  // High first, so that nothing falls on the near lamp; then down at that one.
  for (let i = 0; i < 24; i++) {
    const far = !me.see().gone('lamp2') && i < 16;
    me.aim(far ? 5 : -20, 100);
    yield* me.wait(0.6);
    me.aim(far ? 5 : -20, 100);
    yield* me.until((v) => v.me.ready, 4);
    yield* me.tap('fire', 0.1);
    yield* me.wait(0.9);
  }
}
