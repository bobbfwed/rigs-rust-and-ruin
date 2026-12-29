// Saw off the branch it stands on: the near neck of the roof while it is on its way, the far one behind it. With what one is given it is a gamble.
const open = (me, x) => (me.see().ground(x, 540) ?? 9999) > 650;
const cut = (me, x) => { for (let q = x - 30; q <= x + 30; q += 10) if (open(me, q)) return true; return false; };
export function* play(me) {
  yield* me.driveTo(1100, { secs: 15 });
  me.hold('brace');
  // The near neck, while it is still on its way.
  for (let i = 0; i < 8 && !cut(me, 1382); i++) yield* me.shootAt({ x: 1382, y: 562 }, { shots: 1, secs: 6 });
  yield* me.until((v) => { const f = v.rig('Second'); return !f || (f.x < 1680 && Math.abs(f.vx) < 40); }, 12);
  while (me.see().rig('Second') && me.see().me.guns > 0) {
    const f = me.see().rig('Second');
    if (f.y > 620) yield* me.wait(1); // (It is down there. The water does the rest.)
    else if (cut(me, 1730)) yield* me.shootAt('Second', { shots: 1, secs: 6 });
    else yield* me.shootAt({ x: 1730, y: 562 }, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
