// The mine again, with a scattergun among the guns: its pellets are there first and have no blast, so the glass right below the mine is whole more often. Then not a shell until Freight has passed it.
export const build = (b) => { b.part(2, -4, 'scatter'); b.part(-2, -4, 'cannon'); b.part(4, -1, 'cannon'); };
export function* play(me) {
  yield* me.driveTo(2100, { near: 30 });
  yield* me.aimAt('mine1');
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 2480, 12);
  yield* me.shootAt('mine1', { shots: 3, secs: 8 });
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 2270, 12);
  for (let n = 0; n < 40 && me.see().rig('Freight'); n++) { yield* me.shootAt('Freight', { shots: 1, secs: 6 }); yield* me.wait(0.1); }
}
