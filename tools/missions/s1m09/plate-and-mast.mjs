// A shell of plate with a flak gun on top and a mast that reaches the high cog in a hop, and then to and fro.
export const build = (b) => {
  b.beam(0, -2, 0, -5);
  b.mirror((m) => {
    m.beam(2, 2, 4, 3); m.beam(2, 0, 4, 3); m.part(4, 3, 'wheel');
    m.beam(2, 0, 4, -1); m.beam(2, -2, 4, -1); m.beam(2, -2, 2, -4); m.beam(0, -2, 2, -4);
    m.beam(4, 3, 4, -1, 'plate'); m.beam(4, -1, 2, -4, 'plate'); m.beam(2, -4, 0, -5, 'plate');
    m.beam(2, -4, 0, -9);
  });
  b.part(0, -5, 'flak');
};
function* watch(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 420);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
function* drive(me) {
  yield* me.hop(100);
  yield* me.wait(1);
  for (;;) { yield* me.driveTo(950, { secs: 6 }); yield* me.driveTo(1450, { secs: 6 }); }
}
export function* play(me) { yield* me.together(drive(me), watch(me)); }
