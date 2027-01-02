// To meet it: over the bridge, past the cog, and the mine shot as it passes below. That takes its guns, and two mortars do the rest on the way back.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'mortar')); };
export function* play(me) {
  yield* me.driveTo(2100, { near: 30 });
  yield* me.aimAt('mine1');
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 2480, 12);
  yield* me.shootAt('mine1', { shots: 2, secs: 6 });
  for (let n = 0; n < 40 && me.see().rig('Freight'); n++) { yield* me.shootAt('Freight', { shots: 1, secs: 6 }); yield* me.wait(0.1); }
}
