// Two mortars at the two thin places of the roof, and drop in.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'mortar', 90); b.part(2, -4, 'mortar', 90); };
/** One thin place of the roof, then the other, and in as soon as there is a way down. */
function* roof(me) {
  for (let i = 0; i < 8; i++) {
    for (const x of [1618, 1834]) {
      yield* me.driveTo(1400, { secs: 5 });
      yield* me.shootAt({ x, y: 612 }, { shots: 1, secs: 8, lob: true });
    }
    if ((me.see().ground(1725) ?? 0) < 700) continue;
    me.hold('right');
    yield* me.until((v) => v.me.y > 700 || v.me.stuck, 6);
    me.release();
    if (me.see().me.y > 700) return;
  }
}
export function* play(me) {
  yield* roof(me);
}
