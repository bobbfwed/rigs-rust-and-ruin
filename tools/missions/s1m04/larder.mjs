// First the other way: the little door behind the start, and what is in there. Then through the big ones.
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
  me.aim(178, 100);
  yield* me.wait(0.6);
  for (let i = 0; i < 6; i++) {
    const y = [565, 556, 580, 600, 560, 575][i];
    const { me: rig } = me.see(), d = rig.x - 214;
    me.aim(180 - Math.atan2(rig.y - 50 - y + (d * d) / 4100, d) * 57.3, 100);
    yield* me.until((v) => me.arrow().steady && v.me.ready >= 1, 8);
    yield* me.tap('fire', 0.12);
    yield* me.wait(0.6);
    if (me.see().ground(214, 579) > 660) break;
  }
  me.hold('left');
  yield* me.until((v) => v.gone('cog1'), 5);
  me.release('left');
  yield* me.driveTo(740);
  yield* open(me, 950, 740);
  yield* me.driveTo(1330);
  yield* open(me, 1555, 1330);
  yield* me.driveTo(1990);
}
