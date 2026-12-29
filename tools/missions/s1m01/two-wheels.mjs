// The cheapest cart there is: two wheels on the lower corners of the cradle, and straight on.
export const build = (b) => b.mirror((m) => m.part(2, 2, 'wheel'));
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2040, 38);
  me.release('right');
}
