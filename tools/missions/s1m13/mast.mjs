// For the two copper cogs: a mast under which the gallery still fits, and big wheels, which need no fuel for the steps. A hop right under the chimney, and down for the other.
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); m.beam(2, -4, 0, -9); }); };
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
  yield* me.driveTo(1800, { secs: 20, near: 15 });
  for (let i = 0; i < 4 && !me.see().gone('cog3'); i++) {
    yield* me.driveTo(1800, { secs: 5, near: 15 });
    yield* me.until((v) => v.me.fuel > 105, 12);
    yield* me.hop(100);
    yield* me.wait(1);
  }
  me.hold('right');
  yield* me.until((v) => v.me.y > 1800, 10);
  me.release();
  yield* me.driveTo(2180, { secs: 10 });
  me.hold('right');
  yield* me.until((v) => v.me.x > 4600, 60);
  me.release();
}
