// Both mounds on the way: open them with two cannons, whose small holes big wheels hardly notice, drive over, and then the roof.
export const build = (b) => { b.part(2, -4, 'cannon'); b.unpart(-4, 3); b.unpart(4, 3); b.part(-4, 3, 'bigwheel'); b.part(4, 3, 'bigwheel'); };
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
function* dig(me, x, y, name) {
  for (let i = 0; i < 4 && !me.see().gone(name); i++) {
    yield* me.driveTo(x - 220, { secs: 6 });
    yield* me.shootAt({ x, y }, { shots: 1, secs: 8, lob: true });
    me.hold('right');
    yield* me.until((v) => v.gone(name) || v.me.x > x + 70 || v.me.stuck, 5);
    me.release();
  }
}
export function* play(me) {
  yield* dig(me, 555, 580, 'cog1');
  yield* dig(me, 1020, 576, 'cog2');
  yield* roof(me);
}
