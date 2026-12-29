// Wheels under short legs, and a hop below the cog.
export const build = (b) => b.mirror((m) => { m.beam(2, 2, 4, 3); m.beam(2, 0, 4, 3); m.part(4, 3, 'wheel'); });
export function* play(me) {
  me.hold('right');
  // It takes most of a second to charge, and the rig goes on meanwhile.
  yield* me.until((v) => v.me.x > 740, 30);
  yield* me.hop();
  yield* me.until((v) => v.me.x > 2040, 30);
  me.release('right');
}
