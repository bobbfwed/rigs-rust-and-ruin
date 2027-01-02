// No dome, no flak: a cart of steel that is never where the shells come down. It drives to and fro, and hops a moment after every turn: the guns aim
// ahead of whoever drives, and a hop is faster than that.
export const build = (b) => b.mirror((m) => { m.beam(2, 2, 4, 3, 'steel'); m.beam(2, 0, 4, 3, 'steel'); m.part(4, 3, 'wheel'); });
export function* play(me) {
  for (let dir = 'left'; ; dir = dir === 'left' ? 'right' : 'left') {
    me.release(); me.hold(dir);
    yield* me.wait(0.8);
    yield* me.hop(100);
    yield* me.until((v) => (dir === 'left' ? v.me.x < 900 : v.me.x > 1500), 8);
  }
}
