// First under the ledge on the left for the hidden cog, down again for a rest, then up in one climb.
export function* play(me) {
  for (let i = 0; i < 5 && !me.see().gone('cog3'); i++) {
    yield* me.driveTo(500, { secs: 20, hops: false });
    yield* me.until((v) => v.me.fuel > 140, 20);
    yield* me.flyTo(270, 1100);
    yield* me.until((v) => v.gone('cog3'), 0.3);
    yield* me.land();
  }
  yield* me.driveTo(900, { secs: 20, hops: false });
  yield* me.until((v) => v.me.fuel > 200, 20);
  yield* me.flyTo(930, 800, { through: true });
  yield* me.flyTo(1000, 560, { through: true });
  yield* me.flyTo(1500, 560);
  yield* me.land({ x: 1500 });
}
