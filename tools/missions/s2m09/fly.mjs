// Down to cradle, wheels and one thruster. Its fuel does not last from the start to the flag: driving as far as the jetty goes, then low through the gate.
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
  yield* me.flyTo(3600, 530, { secs: 6, near: 60, through: true });
  yield* me.flyTo(4110, 530, { secs: 6, near: 60, through: true });
  yield* me.flyTo(4420, 440, { secs: 7, near: 60, through: true });
  me.release('up', 'leanl', 'leanr');
  me.hold('right');
  yield* me.until((v) => v.me.x > 4560, 14);
  me.release();
}
