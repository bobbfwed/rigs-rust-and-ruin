// For the clock: one salvo of four at the high lamp on the way, and down the stair without a stop. The chimney gun by gun, the moving lamp from there, and the cave last, on the run.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'cannon')); b.part(0, -2, 'cannon'); b.part(0, 2, 'tank'); };
export function* play(me) {
  me.aim(42, 80);
  yield* me.driveTo(820, { secs: 5, near: 25 });
  me.aim(42, 80); // (Once more: the drive has tilted the gun.)
  yield* me.wait(0.5);
  yield* me.tap('fire', 0.1);
  me.hold('right');
  yield* me.until((v) => v.me.y > 2420 || v.me.stuck, 25);
  if (!me.see().gone('lamp2')) { me.giveUp(); return; }
  me.aim(90, 100);
  yield* me.driveTo(2100, { secs: 7, near: 15 });
  yield* me.until((v) => Math.abs(v.me.vx) < 20, 1.5);
  for (let g = 1; g <= 4 && !me.see().gone('lamp3'); g++) {
    me.gun(g);
    me.aim(90 + (2100 - me.see().me.x) * -0.08, 98);
    yield* me.wait(0.45);
    yield* me.tap('fire', 0.1);
    yield* me.until((v) => v.gone('lamp3'), 1.5);
  }
  me.gun(0);
  if (!me.see().gone('lamp4')) yield* me.shootAt('lamp4', { shots: 4, secs: 20 });
  me.hold('left');
  me.aim(175, 66);
  yield* me.until((v) => v.me.x < 980, 12);
  me.release();
  yield* me.shootAt('lamp1', { shots: 4, secs: 15, angle: 6 });
}
