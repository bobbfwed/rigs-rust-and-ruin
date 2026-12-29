// Two wheels, always on the way somewhere else. One of the guns aims ahead: whenever a new shell is in the air, the other way.
export const build = (b) => b.mirror((m) => m.part(2, 2, 'wheel'));
export function* play(me) {
  let dir = 'left', turnedAt = 0;
  me.hold(dir);
  for (;;) {
    yield* me.wait(0.1);
    const v = me.see(), high = v.shells.some((s) => s.y < 520);
    if (v.t - turnedAt < 1.6 || !(high || v.me.x < 860 || v.me.x > 1540)) continue;
    dir = v.me.x < 900 ? 'right' : v.me.x > 1500 ? 'left' : dir === 'left' ? 'right' : 'left';
    turnedAt = v.t;
    me.release(); me.hold(dir);
  }
}
