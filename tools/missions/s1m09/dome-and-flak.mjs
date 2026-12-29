// The dome keeps shells out and the flak shoots them down: on when one comes near, off while there is none, so that they last.
export const build = (b) => { b.beam(-2, -2, 0, -4); b.beam(2, -2, 0, -4); b.part(0, -4, 'dome'); b.part(2, -2, 'flak'); };
export function* play(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 420);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
