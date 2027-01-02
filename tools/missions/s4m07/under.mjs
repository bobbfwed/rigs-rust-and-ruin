// Three thrusters whose middle is under the middle of the weight: two under the Core, one on a foot of its own under the boom; two tanks on the light side. By way of the beacon.
export const build = (b) => {
  b.beam(7, 3, 10, 3, 'steel'); b.beam(12, -1, 10, 3, 'steel');
  b.part(0, 2, 'thruster'); b.part(2, 2, 'thruster'); b.part(10, 3, 'thruster'); b.part(-2, 0, 'tank');
  b.part(-2, -2, 'tank');
};
export function* play(me) { const s = () => me.see().me; for (let n = 0; n < 5 && s().x < 1110; n++) { yield* me.driveTo(940, { secs: 7 }); yield* me.until((v) => v.me.fuel >= 318, 14); yield* me.flyTo(980, 330, { secs: 6, near: 60, through: true }); yield* me.flyTo(1230, 262, { secs: 6, near: 30, through: true }); yield* me.flyTo(1480, 390, { secs: 6, near: 60, through: true }); yield* me.land({ x: 1530, secs: 5 }); } for (let i = 0; i < 20; i++) { yield* me.driveTo(1540, { secs: 5 }); yield* me.wait(0.6); } }
