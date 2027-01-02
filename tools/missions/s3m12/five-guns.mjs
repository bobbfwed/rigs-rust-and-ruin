// For the clock and the glass: five cannons and jets, every lamp with one or two full volleys, the cave first. Flat into the cave, so that the glass above the line stays whole.
export const build = (b) => { b.mirror((m) => { m.part(2, -4, 'cannon'); m.part(4, -1, 'cannon'); }); b.gear('jets'); };
export function* play(me) {
  yield* me.shootAt('lamp2', { shots: 3, secs: 12 });
  me.hold('right');
  yield* me.until((v) => v.me.y > 2380 && v.me.onGround, 20);
  me.release('right');
  yield* me.shootAt('lamp1', { shots: 3, secs: 10, angle: 14 });
  yield* me.driveTo(2110, { hops: false, secs: 8, near: 30 });
  yield* me.shootAt('lamp3', { shots: 2, secs: 8, angle: 86 });
  yield* me.driveTo(2330, { hops: false, secs: 4 });
  while (me.see().left > 1 && !me.see().gone('lamp4')) {
    yield* me.aimAt('lamp4', {});
    if (me.see().me.ready) { me.hold('fire'); yield* me.wait(0.2); me.release('fire'); }
    yield* me.wait(0.2);
  }
}
