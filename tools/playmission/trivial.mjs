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
export const TRIVIAL = {
  nothing: function* () {},
  right: function* (me) { me.hold('right'); },
  left: function* (me) { me.hold('left'); },
  'right, hopping': (me) => hopping(me, 'right'),
  'left, hopping': (me) => hopping(me, 'left'),
  'eject, roll right': (me) => rolling(me, 'right'),
  'eject, roll left': (me) => rolling(me, 'left'),
};
