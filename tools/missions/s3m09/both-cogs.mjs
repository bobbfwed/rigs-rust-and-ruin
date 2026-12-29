// The bare cradle again, with two tanks: below the second shelf for one cog, along the third for the other, then the rest of the way.
export const build = (b) => {
  b.unpart(0, -5);
  b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); });
  b.cut(0, -2, 0, -5);
  b.part(0, 2, 'thruster'); b.mirror((m) => m.part(2, -2, 'tank'));
};
export function* play(me) {
  yield* me.flyTo(260, 1200, { near: 40 });
  yield* me.flyTo(600, 1230, { through: true });
  yield* me.flyTo(900, 1200, { through: true });
  yield* me.flyTo(910, 850, { through: true });
  yield* me.flyTo(960, 700, { near: 60 });
  yield* me.flyTo(1300, 730, { through: true });
  yield* me.flyTo(1630, 725, { near: 45 });
  yield* me.land({ x: 1600 });
  yield* me.wait(3);
  yield* me.flyTo(1300, 690, { through: true });
  yield* me.flyTo(1000, 690, { near: 60 });
  yield* me.flyTo(810, 640, { through: true, near: 50 });
  yield* me.flyTo(890, 420, { through: true, near: 50 });
  yield* me.flyTo(930, 210, { near: 60 });
  yield* me.flyTo(1300, 220, { near: 60 });
  yield* me.land({ x: 1360 });
}
