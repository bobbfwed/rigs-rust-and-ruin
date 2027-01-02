// The first rig as it is, without a credit spent.
export const build = () => {};
/** To and fro over the middle of the roof: the shells come down where it was, and that is always roof. */
function* pace(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1050, 15);
  for (let dir = 'left'; ; dir = dir === 'left' ? 'right' : 'left') {
    me.release(); me.hold(dir);
    yield* me.until((v) => (dir === 'left' ? v.me.x < 980 : v.me.x > 1220), 6);
  }
}
export const play = pace;
