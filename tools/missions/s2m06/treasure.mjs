// The gun it came with opens both mounds, whose small holes the wheels run through; a drill beside it is for the roof.
export const build = (b) => { b.part(2, -4, 'drill', 90); };
/** One end of the roof, then the other, and in as soon as there is a way down. */
function* roof(me) {
  for (let i = 0; i < 8; i++) {
    for (const x of [1580, 1780]) {
      yield* me.driveTo(1370, { secs: 9 });
      yield* me.shootAt({ x, y: 604 }, { shots: 1, secs: 8, lob: true });
    }
    if ((me.see().ground(1680) ?? 0) < 700) continue;
    me.hold('right');
    yield* me.until((v) => v.me.y > 700 || v.me.stuck, 6);
    me.release();
    // (Down there, but perhaps past the flag, where the wall has gone as well.)
    if (me.see().me.y > 700) { yield* me.driveTo(1675, { secs: 8, near: 60 }); return; }
  }
}
function* dig(me, x, y, name) {
  for (let i = 0; i < 4 && !me.see().gone(name); i++) {
    if (me.see().me.x > x - 150) yield* me.driveTo(x - 220, { secs: 6 });
    yield* me.shootAt({ x, y }, { shots: 1, secs: 8, lob: true });
    me.hold('right');
    yield* me.until((v) => v.gone(name) || v.me.x > x + 70 || v.me.stuck, 5);
    me.release();
  }
}
export function* play(me) {
  me.gun(1);
  yield* dig(me, 555, 580, 'cog1');
  yield* me.driveTo(800, { secs: 6 });
  yield* dig(me, 1020, 576, 'cog2');
  me.gun(2);
  yield* roof(me);
}
