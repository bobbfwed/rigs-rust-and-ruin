// Two mortars beside the cannon, and one volley at the middle of the bridge as soon as Freight is on it: what is beyond the cut falls, with everything on it.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  const cut = { x: 1500, y: 800 };
  yield* me.driveTo(1000);
  yield* me.aimAt(cut);
  // (The shells are a second on their way.)
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 1830, 40);
  yield* me.shootAt(cut, { shots: 1, secs: 5 });
  for (let n = 0; n < 20 && me.see().rig('Freight'); n++) { yield* me.shootAt('Freight', { shots: 1, secs: 6 }); yield* me.wait(0.1); }
}
