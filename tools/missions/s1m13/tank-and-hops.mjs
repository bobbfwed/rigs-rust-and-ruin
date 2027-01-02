// Nearly the clock: big wheels for the steps, and a tank, so that every straight and every step gets its hop. The engine is slower: it only runs into the walls of the shaft. It misses the clock by 2 to 3 s: the armour is heavy.
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); }); b.part(0, -5, 'tank'); };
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
  for (const x of [1500, 3330, 3630, 3930]) {
    yield* me.until((v) => v.me.x > x, 30);
    yield* me.hop(100);
  }
  yield* me.until((v) => v.me.x > 4600, 60);
  me.release();
}
