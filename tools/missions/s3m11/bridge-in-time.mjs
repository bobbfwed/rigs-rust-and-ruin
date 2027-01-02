// The bridge again, with five cannons: with the volley under way before Freight is on the bridge it is down within 28 seconds.
export const build = (b) => b.mirror((m) => { m.part(2, -4, 'cannon'); m.part(4, -1, 'cannon'); });
export function* play(me) {
  const cut = { x: 1480, y: 800 };
  yield* me.driveTo(1000);
  yield* me.aimAt(cut);
  // (The shells are a second on their way.)
  yield* me.until((v) => !v.rig('Freight') || v.rig('Freight').x < 1830, 40);
  yield* me.shootAt(cut, { shots: 1, secs: 5 });
  for (let n = 0; n < 20 && me.see().rig('Freight'); n++) { yield* me.shootAt('Freight', { shots: 1, secs: 6 }); yield* me.wait(0.1); }
}
