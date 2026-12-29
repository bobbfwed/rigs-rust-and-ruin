// A rig no wider than the hole it digs: off with the wide legs and the plates, wheels right under the cradle, two mortars on top.
export const build = (b) => {
  for (const s of [-1, 1]) {
    b.unpart(4 * s, 3);
    b.cut(4 * s, -1, 4 * s, 3); b.cut(2 * s, 2, 4 * s, 3); b.cut(2 * s, 0, 4 * s, 3); b.cut(2 * s, -4, 4 * s, -1); b.cut(4 * s, -1, 2 * s, 0); b.cut(2 * s, -2, 4 * s, -1);
    b.part(2 * s, 2, 'wheel');
  }
  b.unpart(0, -5); b.cut(0, -5, -2, -4); b.cut(0, -5, 2, -4); b.cut(0, -5, 0, -2);
  b.part(-2, -2, 'mortar', 90); b.part(2, -2, 'mortar', 90);
  b.cut(2, -4, 2, -2); b.cut(2, -4, 0, -2); b.cut(-2, -4, -2, -2); b.cut(-2, -4, 0, -2);
};
export function* play(me) {
  yield* me.driveTo(1470, { secs: 15 });
  yield* me.shootAt({ x: 1725, y: 620 }, { shots: 3, secs: 18, lob: true });
  for (let i = 0; i < 6; i++) {
    me.hold('right');
    yield* me.until((v) => v.me.y > 720 || (v.me.stuck && v.me.x > 1600), 5);
    me.release();
    if (me.see().me.y > 700) break;
    yield* me.driveTo(1500, { secs: 4 });
    yield* me.shootAt({ x: 1725, y: 640 }, { shots: 1, secs: 8, lob: true });
  }
}
