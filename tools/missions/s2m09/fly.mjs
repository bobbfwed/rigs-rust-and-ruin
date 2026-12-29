// Plates and gun off, one thruster on: driving as far as the land goes, flying over the last dip.
export const build = (b) => {
  for (const s of [-1, 1]) { b.cut(4 * s, -1, 4 * s, 3); b.cut(2 * s, -4, 4 * s, -1); b.cut(0, -5, 2 * s, -4); }
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.part(0, 2, 'thruster');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 3260, 30);
  me.release();
  yield* me.flyTo(3380, 560, { secs: 4, near: 45, through: true });
  yield* me.flyTo(4050, 500, { secs: 8, near: 60, through: true });
  yield* me.flyTo(4550, 460, { secs: 8, near: 60 });
  yield* me.land();
  yield* me.driveTo(4560, { secs: 5 });
}
