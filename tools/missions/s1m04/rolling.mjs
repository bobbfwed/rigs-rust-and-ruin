// Three cannons, and never a stop: they are loaded again just in time for the second door.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
/** Straight at a place, at full power: near by, a shell hardly drops. */
function* flat(me, x, y) {
  const { me: rig } = me.see(), d = x - rig.x, up = rig.y - 50 - y + (d * d) / 4100;
  me.aim(Math.atan2(up, d) * 57.3, 100);
  yield* me.until((v) => me.arrow().steady && v.me.ready >= 1, 8);
  yield* me.tap('fire', 0.12);
  yield* me.wait(0.8);
}
/** The highest thing in the doorway around x that a rig would touch, or null. */
function inTheWay(me, x) {
  let y = null;
  const road = x > 1200 ? 698 : 674;
  for (const dx of x > 1200 ? [-50, -42, 48, 56] : [-14, 0, 14]) { const top = me.see().ground(x + dx, road - 95); if (top < road - 14) y = Math.min(y ?? 999, Math.max(road - 108, top + 8)); }
  return y;
}
/** One shell after the other at what is still in the way there. Then through, or back and once more. */
function* open(me, x, from) {
  for (let i = 0; i < 6; i++) {
    for (let n = 0, y; n < 9 && (y = inTheWay(me, x)) !== null; n++) yield* flat(me, x, y + [0, -9, 6][n % 3]);
    me.hold('right');
    if (yield* me.until((v) => v.me.x > x + 80, 4)) { me.release('right'); return; }
    me.release('right');
    me.hold('left');
    yield* me.until((v) => v.me.x < from, 4);
    me.release('left');
    yield* flat(me, x, x > 1200 ? 588 : 564);
  }
}
export function* play(me) {
  me.aim(4, 100);
  me.hold('right');
  yield* me.until((v) => v.me.x > 660, 6);
  yield* me.tap('fire', 0.12);
  yield* me.until((v) => v.me.x > 1230 && v.me.ready >= 1, 5);
  if (me.see().me.x < 1050) { me.release('right'); yield* open(me, 950, 740); me.hold('right'); yield* me.until((v) => v.me.x > 1230 && v.me.ready >= 1, 6); }
  me.aim(4, 100);
  yield* me.tap('fire', 0.12);
  if (!(yield* me.until((v) => v.me.x > 1960, 6))) { me.release('right'); me.hold('left'); yield* me.wait(1); me.release('left'); yield* open(me, 1555, 1330); yield* me.driveTo(1990); }
  me.release('right');
}
