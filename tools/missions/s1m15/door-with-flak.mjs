// By the door: a flak gun keeps the big shells off while it waits in the ditch.
export const build = (b) => b.part(0, -5, 'flak');
function* watch(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 420);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
/** Over the roof, through the ditch to the corner for the cog, back down, and against the door until a shell opens it. */
function* corner(me) {
  me.hold('right');
  yield* me.until((v) => v.gone('cog1') || v.me.x > 1960, 40);
  me.release(); me.hold('left');
  yield* me.until((v) => v.me.x < 1200, 60);
}
export function* play(me) { yield* me.together(corner(me), watch(me)); }
