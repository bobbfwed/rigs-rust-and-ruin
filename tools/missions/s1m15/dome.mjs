// A dome for the seconds until the roof gives.
export const build = (b) => b.part(0, -5, 'dome');
function* watch(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 420);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
/** To and fro over the middle of the roof: the shells come down where it was, and that is always roof. */
function* pace(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1050, 15);
  for (let dir = 'left'; ; dir = dir === 'left' ? 'right' : 'left') {
    me.release(); me.hold(dir);
    yield* me.until((v) => (dir === 'left' ? v.me.x < 980 : v.me.x > 1220), 6);
  }
}
export function* play(me) { yield* me.together(pace(me), watch(me)); }
