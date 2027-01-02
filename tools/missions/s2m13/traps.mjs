// The first rig, its gun turned to the right, for nothing. One for each trap: the first under the mines, the second in the tunnel, the third on the bridge.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'cannon', 30); };
export function* play(me) {
  const foes = () => { const v = me.see(); return v.rigs.filter((r) => !v.gone(r.name) && r.hurt !== 'nearly gone').sort((a, b) => a.x - b.x); };
  /** With the gun on the place: fires when one of them is between the two places. */
  const spring = function* (place, from, to, secs) {
    yield* me.aimAt(place);
    for (let t = 0; t < secs * 10; t++) {
      if (foes().some((r) => r.x > from && r.x < to) && me.see().me.ready) break;
      yield* me.wait(0.1);
    }
    me.release('fire'); me.hold('fire'); yield* me.wait(0.1); me.release('fire');
    yield* me.wait(0.7);
  };
  yield* me.driveTo(2240, { hops: false, secs: 6 });
  yield* spring({ x: 2500, y: 680 }, 2540, 2660, 5);
  yield* me.driveTo(1740, { hops: false, secs: 6 });
  yield* spring({ x: 1950, y: 680 }, 1990, 2130, 8);
  // The third is close behind: turn as soon as the bridge is crossed, and fire while it is still on it, straight down at the neck.
  const neck = () => { const v = me.see().me; me.aim(-Math.atan2(800 - v.y + 50, 1085 - v.x) * 180 / Math.PI, 95); };
  me.hold('left');
  yield* me.until((v) => v.me.x < 860, 10);
  me.release();
  neck();
  for (let cut = false; ;) {
    const v = me.see(), near = v.rigs.filter((r) => !v.gone(r.name)).sort((a, b) => a.x - b.x);
    if (!cut && near.some((r) => r.x > 1060 && r.x < 1310) && v.me.ready) {
      neck(); yield* me.wait(0.25);
      me.hold('fire'); yield* me.wait(0.1); me.release('fire');
      yield* me.wait(0.7);
      cut = !me.see().clear || me.see().clear(1020, 790, 1020, 840);
    } else if (near.length && (near[0].x < 1000 || cut)) yield* me.shootAt(near[0].name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
