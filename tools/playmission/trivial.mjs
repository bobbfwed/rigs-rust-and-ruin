// What somebody does who does not think: no mission may be won by it (with the first rig, and without spending anything).

function* hopping(me, dir) {
  me.hold(dir);
  for (;;) {
    if (me.see().me.flies) { me.hold('up'); yield* me.wait(1); continue; }
    yield* me.hop(100);
    yield* me.wait(0.4);
  }
}
function* rolling(me, dir) {
  me.eject();
  yield* me.wait(0.5);
  me.hold(dir);
  // (A loose Core jumps with the same key.)
  for (;;) { yield* me.tap('up', 0.1); yield* me.wait(0.5); }
}
/** Out of the rig at once, and away from the nearest foe, with the jump held: nothing may be won by running away, nor things picked up that a rig has to fetch. */
function* fleeing(me) {
  me.eject();
  yield* me.wait(0.5);
  me.hold('up');
  for (;;) {
    const v = me.see(), foes = v.rigs.filter((r) => !r.friend).sort((a, b) => Math.abs(a.x - v.me.x) - Math.abs(b.x - v.me.x));
    const away = foes.length && foes[0].x > v.me.x ? 'left' : 'right';
    me.release(away === 'left' ? 'right' : 'left');
    me.hold(away);
    yield* me.wait(0.5);
  }
}
export const TRIVIAL = {
  nothing: function* () {},
  right: function* (me) { me.hold('right'); },
  left: function* (me) { me.hold('left'); },
  'right, hopping': (me) => hopping(me, 'right'),
  'left, hopping': (me) => hopping(me, 'left'),
  'eject, roll right': (me) => rolling(me, 'right'),
  'eject, roll left': (me) => rolling(me, 'left'),
  'eject and flee, jumping': fleeing,
};
