// Straight up past all the ledges, and one lean at the top.
export function* play(me) {
  me.hold('up');
  yield* me.until((v) => v.me.y < 820, 10);
  yield* me.flyTo(1000, 560, { through: true });
  yield* me.flyTo(1500, 560);
  yield* me.land({ x: 1500 });
}
