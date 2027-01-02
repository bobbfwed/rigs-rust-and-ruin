// Tracks: slow, but nothing stops them.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'track'); });
/** Down the shaft: off the rim, off the first ledge, back off the second, and off the third. */
function* down(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 1000, 14);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('right'); me.hold('left');
  yield* me.until((v) => v.me.y > 1200, 6);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('left'); me.hold('right');
}
export function* play(me) {
  yield* down(me);
  yield* me.until((v) => v.me.x > 4650, 80);
  me.release();
}
