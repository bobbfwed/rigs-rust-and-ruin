// Three thrusters and three tanks carry all of it over the mountain, past both cogs. Whoever comes down short rests, and goes up again.
export const build = (b) => {b.part(0,-2,'tank'); b.part(-2, 2, 'thruster'); b.part(2, 2, 'thruster'); b.part(0, 2, 'thruster'); b.part(-2, -2, 'tank'); b.part(2, -2, 'tank'); };
export function* play(me) {
  yield* me.driveTo(1240);
  yield* me.shootAt('Customs', { shots: 4, secs: 40 });
  for (let i = 0; i < 4 && me.see().me.x < 1850 && me.see().left > 20; i++) {
    me.release();
    yield* me.wait(1);
    yield* me.driveTo(1360, { hops: false });
    yield* me.until((v) => v.me.fuel > v.me.fuelMost * 0.95, 30);
    yield* me.flyTo(1400, 440, { through: true, near: 50, secs: 6 });
    if (!me.see().gone('cog1')) yield* me.flyTo(1560, 450, { through: true, near: 45, secs: 4 });
    yield* me.flyTo(1840, 330, { through: true, near: 70, secs: 6 });
  }
  yield* me.flyTo(2030, 450, { through: true, near: 45, secs: 5 });
  me.release();
  yield* me.wait(3);
  me.hold('right');
  yield* me.until((v) => v.me.x > 2900, 40);
  me.release();
}
