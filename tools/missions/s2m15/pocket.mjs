// The same way, and off the third ledge the other way for once: down into the pocket in the far wall, where a cog lies.
export function* play(me) {
  yield* me.driveTo(760, { secs: 12 });
  yield* me.wait(0.3);
  me.eject();
  me.hold('right');
  yield* me.until((v) => v.me.x > 1300, 12);
  yield* alone(me);
}
function* alone(me) {
  // The chasm: the jump is asked for just before the edge, and held as long as it flies.
  yield* me.until((v) => v.me.x > 1395, 6);
  me.hold('up'); yield* me.wait(0.5); me.release('up');
  yield* me.until((v) => v.me.x > 2230, 10);
  me.release();
  yield* chimney(me);
}
/** From ledge to ledge: along the wall on the other side, up, and over while it still rises. */
const FLOOR = [2300, 2177, 2053, 1930, 1807, 1683, 1560];
function* chimney(me) {
  for (let i = 0; i < 25; i++) {
    yield* me.until((v) => v.me.onGround && Math.abs(v.me.vy) < 30, 2);
    const n = FLOOR.filter((y) => me.see().me.y < y - 2).length; // (So many floors are below it: n is the next one.)
    if (n >= 7) break;
    if (n === 4 && !me.see().gone('cog1')) {
      // (A little below the third ledge: just roll off it, and with one jump back out.)
      me.hold('left'); yield* me.until((v) => v.me.x < 2230 && Math.abs(v.me.vx) < 20, 2); me.release('left');
      me.hold('right');
      yield* me.until((v) => v.gone('cog1') || v.me.stuck, 2.5);
      me.release('right'); me.hold('left');
      yield* me.until((v) => v.me.x < 2330, 2);
      me.release('left');
      yield* me.wait(0.5);
      continue;
    }
    const side = n % 2 === 1 ? 'left' : 'right', back = side === 'right' ? 'left' : 'right';
    me.hold(back); yield* me.until((v) => (back === 'right' ? v.me.x > 2340 : v.me.x < 2230) && Math.abs(v.me.vx) < 20, 2.5); me.release(back);
    me.hold('up'); yield* me.wait(0.12); me.release('up');
    yield* me.until((v) => v.me.y < FLOOR[n] + 5, 1);
    me.hold(side);
    yield* me.until((v) => (side === 'left' ? v.me.x < 2268 : v.me.x > 2302), 1.5);
    me.release(side);
    yield* me.wait(0.35);
  }
  me.hold('right');
  yield* me.until((v) => v.me.x > 2780, 8);
  me.release();
}
