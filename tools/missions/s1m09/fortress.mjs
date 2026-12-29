// It stays where it is, under a dome, with a flak gun on either side and a slope of plate below each. Dome and flak are only on while shells are near, so that they last.
export const build = (b) => { b.beam(-2, -2, 0, -4); b.beam(2, -2, 0, -4); b.part(0, -4, 'dome'); b.mirror((m) => { m.part(2, -2, 'flak'); m.beam(2, 2, 4, 1); m.beam(2, 0, 4, 1); m.beam(4, 1, 2, -2, 'plate'); }); };
function* watch(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 420);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
export function* play(me) { me.hold('brace'); yield* watch(me); }
