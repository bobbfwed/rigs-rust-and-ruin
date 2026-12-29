// A steel boom in front: its tip touches the mines first, and one simply drives.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(0, -5, -2, -4); m.cut(-2, -4, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.beam(4, 3, 12, 3, 'steel'); b.beam(4, -1, 12, 3, 'steel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2850, 60);
  me.release();
}
