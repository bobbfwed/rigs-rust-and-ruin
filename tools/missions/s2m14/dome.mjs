// The same high wall, and instead of a roof a dome on a short crane beside Beacon, switched on only while a shell from above is close: it lasts for eight seconds in all.
export const build = (b) => {
  const st = (...p) => b.beam(...p, 'steel'), pl = (...p) => b.beam(...p, 'plate');
  st(2, 2, 4, 3); st(2, 0, 4, 3); b.part(4, 3, 'wheel');
  st(-2, 2, -5, 3); st(-2, 0, -5, 3); b.part(-5, 3, 'wheel');
  st(-2, 0, -5, -1); st(-2, -2, -5, -1); pl(-5, -1, -5, -5); st(-2, -2, -5, -5); pl(-5, -5, -4, -9); st(-2, -2, -4, -9);
  st(2, -2, 3, -7); st(-2, -2, 3, -7); st(3, -7, 10, -9); st(2, -2, 10, -9); b.part(10, -9, 'dome', 90);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1140, 3);
  me.release(); me.hold('brace');
  for (;;) {
    const near = me.see().shells.some((s) => s.x > 1200 && Math.hypot(s.x - 1250, s.y - 700) < 340);
    me.guard(near);
    yield* me.wait(0.05);
  }
}
