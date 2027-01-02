// A wall against the flat gun, and a dome on a short crane beside Beacon against the other one: switched on only while a shell is close, as it lasts for eight seconds in all.
export const build = (b) => {
  b.beam(2, 2, 4, 3, 'steel'); b.beam(2, 0, 4, 3, 'steel'); b.part(4, 3, 'wheel');
  b.beam(-2, 2, -7, 3, 'steel'); b.beam(-2, 0, -7, 3, 'steel'); b.part(-7, 3, 'wheel');
  b.beam(-7, 3, -7, -1, 'plate'); b.beam(-2, 0, -7, -1); b.beam(-2, -2, -7, -5); b.beam(-7, -1, -7, -5, 'plate');
  b.beam(2, -2, 3, -7); b.beam(-2, -2, 3, -7); b.beam(-7, -5, 3, -7);
  b.beam(3, -7, 8, -9); b.beam(2, -2, 8, -9); b.part(8, -9, 'dome', 90);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1140, 3);
  me.release(); me.hold('brace');
  for (;;) {
    const near = me.see().shells.some((s) => Math.hypot(s.x - 1230, s.y - 720) < 260);
    me.guard(near);
    yield* me.wait(0.05);
  }
}
