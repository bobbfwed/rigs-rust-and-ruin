// Two tanks and no stop: every gate is passed in motion.
export const build = (b) => { b.part(0, 2, 'thruster'); b.part(-2, -2, 'tank'); b.part(2, -2, 'tank'); };
export function* play(me) {
  yield* me.flyTo(600, 890, { near: 35, through: true });
  yield* me.flyTo(850, 890, { near: 35, through: true });
  yield* me.flyTo(1120, 655, { near: 35, through: true });
  yield* me.flyTo(1330, 655, { near: 35, through: true });
  yield* me.flyTo(1570, 442, { near: 35, through: true });
  yield* me.flyTo(1800, 442, { near: 35, through: true });
  yield* me.flyTo(2540, 560, { through: true });
  yield* me.land();
}
