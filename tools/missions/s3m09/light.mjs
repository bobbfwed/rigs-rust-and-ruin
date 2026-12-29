// Everything off: the bare cradle with one thruster below and one tank above, straight up through the gap in one go, around the mines.
export const build = (b) => {
  b.unpart(0, -5);
  b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); });
  b.cut(0, -2, 0, -5);
  b.part(0, 2, 'thruster'); b.part(0, -2, 'tank');
};
export function* play(me) {
  yield* me.flyTo(900, 1300, { through: true });
  yield* me.flyTo(900, 1000, { through: true });
  yield* me.flyTo(900, 850, { through: true });
  yield* me.flyTo(800, 690, { through: true, near: 50 });
  yield* me.flyTo(800, 560, { through: true });
  yield* me.flyTo(900, 420, { through: true });
  yield* me.flyTo(940, 210, { near: 60 });
  yield* me.flyTo(1300, 220, { near: 60 });
  yield* me.land({ x: 1360 });
}
