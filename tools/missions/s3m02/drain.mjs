// Down into the pit, the plug of the drain shot away, and underneath: the rig is rebuilt so low that it fits.
export const build = (b) => { b.unpart(0, -4); b.cut(-2, -2, 0, -4); b.cut(2, -2, 0, -4); b.part(2, 0, 'scatter', 0); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 640, 14);
  me.release();
  yield* me.wait(0.6);
  const angles = [0, 22, -18, 10, -8, 25, -22, 0];
  for (const a of [...angles, ...angles]) {
    if (me.see().ground(775, 900) >= 945 && me.see().ground(775, 880)>=945) break;
    me.aim(a, 100); yield* me.wait(0.5);
    yield* me.until((v) => v.me.ready >= 1, 4);
    yield* me.tap('fire'); yield* me.wait(0.6);
  }
  me.hold('right');
  yield* me.until((v) => v.me.x > 2290, 40);
  me.release();
}
