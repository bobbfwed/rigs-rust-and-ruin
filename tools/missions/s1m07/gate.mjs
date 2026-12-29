// Two scatterguns: from close by they and the cannon take the gate down from the bottom to the top, and then they settle it at arm's length.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'scatter'));
export function* play(me) {
  yield* me.driveTo(1050);
  for (const angle of [-30, -20, -8, 4, -30, -15, 0, -25, -10]) {
    yield* me.until((v) => v.me.ready >= 1, 5);
    me.aim(angle, 90);
    yield* me.until(() => me.arrow().steady, 1.5);
    yield* me.tap('fire', 0.12);
    yield* me.wait(0.5);
    if (me.see().ground(1198, 700) > 735 && me.see().ground(1198, 640) > 735) break;
  }
  yield* me.driveTo(1540, { secs: 15 });
  yield* me.shootAt('Neighbour', { shots: 20, secs: 60 });
}
