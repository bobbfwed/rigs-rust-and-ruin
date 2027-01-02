// Everything off but the cradle, a scattergun on its back, and two cannons: low enough for the pellets to come in flat. Otherwise as in mine-with-care, but the scattergun shoots at the mine alone.
export const build = (b) => { b.unpart(0, -5); b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); m.part(2, 2, 'wheel'); }); b.cut(0, -2, 0, -5); b.part(0, -2, 'scatter'); b.part(2, -2, 'cannon'); b.part(-2, -2, 'cannon'); };
export function* play(me) {
  yield* me.driveTo(2150, { near: 30 });
  me.gun(1);
  yield* me.aimAt('mine1');
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 2480, 12);
  yield* me.shootAt('mine1', { shots: 3, secs: 8 });
  me.gun(0);
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 2270, 12);
  for (let n = 0; n < 40 && me.see().rig('Freight'); n++) { yield* me.shootAt('Freight', { shots: 1, secs: 6 }); yield* me.wait(0.1); }
}
