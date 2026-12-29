// The cheapest cart there is: two wheels on the lower corners of the cradle, and straight on.
export const build = (b) => b.mirror((m) => m.part(2, 2, 'wheel'));
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1680, 28);
  me.release('right');
}
