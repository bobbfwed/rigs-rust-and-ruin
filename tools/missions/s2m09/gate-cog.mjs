// As fly, and up into the hollow of the gate for the cog, down again and on.
export const build = (b) => {
  for (const s of [-1, 1]) { b.cut(4 * s, -1, 4 * s, 3); b.cut(2 * s, -4, 4 * s, -1); b.cut(0, -5, 2 * s, -4); }
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); });
  b.part(0, 2, 'thruster');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 3230, 34);
  me.release();
  yield* me.flyTo(3600, 520, { secs: 6, near: 60, through: true });
  yield* me.flyTo(3850, 530, { secs: 5, near: 50 });
  yield* me.flyTo(3850, 385, { secs: 5, near: 25 });
  yield* me.flyTo(3860, 530, { secs: 4, near: 50, through: true });
  yield* me.flyTo(4110, 520, { secs: 6, near: 60, through: true });
  yield* me.flyTo(4420, 440, { secs: 7, near: 60, through: true });
  me.release('up', 'leanl', 'leanr');
  me.hold('right');
  yield* me.until((v) => v.me.x > 4560, 14);
  me.release();
}
