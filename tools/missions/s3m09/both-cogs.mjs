// The bare cradle again, with two tanks: below the second shelf for one cog, along the third for the other, then the rest of the way.
export const build = (b) => {
  b.unpart(0, -5);
  b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); });
  b.cut(0, -2, 0, -5);
  b.part(0, 2, 'thruster'); b.mirror((m) => m.part(2, -2, 'tank'));
};
export function* play(me) {
  yield* me.flyTo(370, 1210, { near: 40 });
  yield* me.flyTo(640, 1310, { through: true });
  yield* me.flyTo(900, 1260, { through: true });
  yield* me.flyTo(910, 850, { through: true });
  yield* me.flyTo(960, 730, { near: 60 });
  yield* me.flyTo(1300, 690, { through: true, near: 60 });
  yield* me.flyTo(1530, 710, { near: 45 });
  yield* me.land({ x: 1480 });
  yield* me.wait(1);
  yield* me.flyTo(1300, 680, { near: 70 });
  yield* me.flyTo(930, 690, { near: 70 });
  yield* me.flyTo(1010, 650, { near: 60 });
  yield* me.flyTo(1010, 490, { through: true, near: 50 });
  yield* me.flyTo(880, 410, { near: 60 });
  yield* me.flyTo(880, 220, { near: 60 });
  yield* me.flyTo(1300, 220, { near: 60 });
  yield* me.land({ x: 1360 });
}
