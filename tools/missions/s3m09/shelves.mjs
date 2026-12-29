// The bare cradle with one thruster and two tanks, and no hurry: down on the first shelf and on the third, resting on both until the needle is up.
export const build = (b) => {
  b.unpart(0, -5);
  b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); });
  b.cut(0, -2, 0, -5);
  b.part(0, 2, 'thruster'); b.mirror((m) => m.part(2, -2, 'tank'));
};
function* rest(me, water) { me.release(); yield* me.until((v) => v.me.fuel >= v.me.fuelMost - 15 || v.edge.floor < water, 14); }
export function* play(me) {
  yield* me.flyTo(900, 1320, { near: 60 });
  yield* me.flyTo(920, 1150, { near: 60 });
  yield* me.flyTo(1200, 1150, { near: 70 });
  yield* me.land({ x: 1200 });
  yield* rest(me, 1330);
  yield* me.flyTo(1180, 1140, { near: 60 });
  yield* me.flyTo(920, 1100, { near: 60 });
  yield* me.flyTo(910, 690, { near: 70 });
  yield* me.flyTo(1200, 690, { near: 70 });
  yield* me.land({ x: 1200 });
  yield* rest(me, 870);
  yield* me.flyTo(1180, 680, { near: 60 });
  yield* me.flyTo(920, 670, { near: 70 });
  yield* me.flyTo(1010, 650, { near: 60 });
  yield* me.flyTo(1010, 490, { through: true, near: 50 });
  yield* me.flyTo(880, 410, { near: 60 });
  yield* me.flyTo(880, 220, { near: 60 });
  yield* me.flyTo(1300, 210, { near: 60 });
  yield* me.land({ x: 1360 });
}
