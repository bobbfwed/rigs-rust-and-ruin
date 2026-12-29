// Wheels on short legs: a hop straight up below the cog, then on to the flag.
export const build = (b) => b.mirror((m) => { m.beam(2, 2, 4, 3); m.beam(2, 0, 4, 3); m.part(4, 3, 'wheel'); });
export function* play(me) {
  yield* me.driveTo(450);
  yield* me.hop();
  yield* me.wait(0.6);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1740, 25);
  me.release('right');
}
