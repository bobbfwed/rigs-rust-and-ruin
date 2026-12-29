// The same dome and flak on wheels: what they do not stop mostly misses.
export const build = (b) => { b.beam(-2, -2, 0, -4); b.beam(2, -2, 0, -4); b.part(0, -4, 'dome'); b.mirror((m) => { m.part(2, -2, 'flak'); m.beam(2, 2, 4, 3); m.beam(2, 0, 4, 3); m.part(4, 3, 'wheel'); }); };
function* watch(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 420);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
function* drive(me) { for (;;) { yield* me.driveTo(950, { secs: 6 }); yield* me.driveTo(1450, { secs: 6 }); } }
export function* play(me) { yield* me.together(drive(me), watch(me)); }
