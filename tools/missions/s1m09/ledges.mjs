// A cart below a dome, up onto both ledges for the cogs, and on. The dome is only on while shells are close, so that it lasts.
export const build = (b) => {
  b.mirror((m) => { m.beam(2, 2, 4, 3, 'steel'); m.beam(2, 0, 4, 3, 'steel'); m.part(4, 3, 'wheel'); });
  b.beam(-2, -2, 0, -4, 'steel'); b.beam(2, -2, 0, -4, 'steel'); b.part(0, -4, 'dome');
};
function* watch(me) {
  let on = false;
  for (;;) {
    const v = me.see(), near = v.shells.some((s) => !s.mine && Math.hypot(s.x - v.me.x, s.y - v.me.y) < 450);
    if (near !== on) { on = near; me.guard(on); }
    yield* me.wait(0.1);
  }
}
function* drive(me) {
  me.hold('left');
  yield* me.until((v) => v.gone('cog1') || v.me.x < 690, 9);
  me.release('left'); me.hold('right');
  yield* me.until((v) => v.gone('cog2') || v.me.x > 1710, 14);
  me.release('right');
  for (let dir = 'left'; ; dir = dir === 'left' ? 'right' : 'left') {
    me.release(); me.hold(dir);
    yield* me.until((v) => (dir === 'left' ? v.me.x < 900 : v.me.x > 1500), 8);
  }
}
export function* play(me) { yield* me.together(drive(me), watch(me)); }
