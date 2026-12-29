// A drill bores a shaft through the roof at each end: what is between falls down, and one drops in after it.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'drill', 90); };
export function* play(me) {
  yield* roof(me);
}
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
