// For the clock: three cannons, and all of it in one breath when the first Hound is well inside the tunnel. One shell for the mines there, one for the mines on the road, one for the last Hound.
export const build = (b) => { b.part(2, -4, 'cannon'); b.part(-2, -4, 'cannon'); };
export function* play(me) {
  me.gun(1);
  yield* me.aimAt('mine5', { angle: 8 });
  yield* me.wait(0.5); yield* me.aimAt('mine5', { angle: 8 });
  yield* me.until((v) => v.rigs.some((r) => r.x < 2080), 15);
  yield* me.tap('fire', 0.1);
  me.gun(2);
  me.aim(15.5, 100); yield* me.wait(0.25);
  yield* me.tap('fire', 0.1);
  me.gun(3);
  yield* me.aimAt('Hound 3'); yield* me.until((v) => v.gone('mine1'), 1); yield* me.aimAt('Hound 3');
  yield* me.tap('fire', 0.1);
  me.gun(0);
  for (let i = 0; i < 12; i++) for (const n of ['Hound', 'Hound 2', 'Hound 3']) if (!me.see().gone(n)) yield* me.shootAt(n, { shots: 2, secs: 9 });
    else yield* me.wait(0.1);
}
