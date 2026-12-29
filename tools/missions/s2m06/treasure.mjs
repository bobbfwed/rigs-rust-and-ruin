// All three mounds on the way, with a small light rig that climbs out of its own holes: dig, drive through, dig on.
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
function* dig(me, x, y, name, shots) {
  yield* me.driveTo(x - 200, { secs: 8 });
  yield* me.shootAt({ x, y }, { shots, secs: 20, lob: true });
  for (let i = 0; i < 4; i++) {
    me.hold('right');
    yield* me.until((v) => v.gone(name) || v.me.x > x + 40 || v.me.stuck, 5);
    me.release();
    if (me.see().gone(name)) return;
    yield* me.driveTo(x - 180, { secs: 5 });
    yield* me.shootAt({ x, y: y + 20 }, { shots: 1, secs: 8, lob: true });
  }
}
export function* play(me) {
  yield* dig(me, 520, 562, 'cog1', 1);
  yield* dig(me, 900, 560, 'cog2', 2);
  yield* dig(me, 1250, 560, 'cog3', 3);
  yield* me.driveTo(1470, { secs: 10 });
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
