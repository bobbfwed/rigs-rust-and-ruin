// A single wheel under the middle: the least money, and it wobbles all the way.
export const build = (b) => b.part(0, 2, 'wheel');
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1740, 28);
  me.release('right');
}
