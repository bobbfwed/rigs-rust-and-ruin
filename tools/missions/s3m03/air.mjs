// Three thrusters and three tanks carry all of it over the mountain, past both cogs. Customs goes first, from where it does not see that far.
export const build = (b) => { b.part(-2, 2, 'thruster'); b.part(2, 2, 'thruster'); b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); b.part(-2, -2, 'tank'); b.part(2, -2, 'tank'); };
export function* play(me) {
  yield* me.driveTo(900);
  yield* me.shootAt('Customs', { shots: 5, secs: 45 });
  for (let i = 0; i < 4 && me.see().me.x < 1700; i++) {
    yield* me.driveTo(1360, { hops: false });
    yield* me.until((v) => v.me.fuel > v.me.fuelMost * 0.95, 20);
    yield* me.flyTo(1400, 460, { through: true, near: 50, secs: 6 });
    if (!me.see().gone('cog1')) yield* me.flyTo(1560, 460, { through: true, near: 45, secs: 4 });
    yield* me.flyTo(1860, 350, { through: true, near: 90, secs: 6 });
    if (me.see().me.x < 1700) { me.release(); yield* me.wait(3); }
  }
  if (me.see().me.x < 1950) yield* me.flyTo(2030, 440, { through: true, near: 60, secs: 5 });
  me.release();
  yield* me.wait(3);
  me.hold('right');
  yield* me.until((v) => v.me.x > 2900, 40);
  me.release();
}
