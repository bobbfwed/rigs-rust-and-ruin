// Shoot the barricade open from afar, put all three to sleep, and run.
export const build = (b) => { b.beam(-2,-2,-4,-4); b.beam(-2,0,-4,-4); b.part(-4, -4, 'emp'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 330, 14); yield* me.hop(100);
  yield* me.until((v) => v.me.x > 560, 3);  me.release();
  yield* me.wait(1);
  yield* me.driveTo(720);
  me.gun(0); me.gun(1);
  for (let i = 0; i < 9 && Math.min(me.see().ground(1315, 600), me.see().ground(1330, 600)) < 785; i++) { yield* me.shootAt({ x: 1315, y: 780 }, { shots: 1, angle: 16 }); yield* me.wait(2.6); }
  me.gun(2); yield* me.wait(0.3);
  const at = { x: 1610, y: 510 };
  let last = null;
  for (let i = 0; i < 4 && !(last && Math.hypot(last.x - at.x, last.y - at.y) < 85); i++) { yield* me.shootAt(at, { shots: 1 }); last = me.see().shots.at(-1) ?? { x: 0, y: 0 }; if (Math.hypot(last.x - at.x, last.y - at.y) >= 85) yield* me.wait(6.3);}
  me.hold('right');  yield* me.until((v) => v.me.x > 2290, 30); me.release(); 
}
