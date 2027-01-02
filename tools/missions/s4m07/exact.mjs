// For the money (a curve; two thrusters under the Core alone never get up): only two, on both sides of the weight.
export const build = (b) => {
  b.beam(7, 3, 9, 3, 'steel'); b.beam(7, -1, 9, 3, 'timber');
  b.part(2, 2, 'thruster'); b.part(9, 3, 'thruster');
};
export function* play(me) { const s = () => me.see().me; for (let n = 0; n < 5 && s().x < 1110; n++) { yield* me.driveTo(900, { secs: 7 }); const full = s().tank ?? 160; yield* me.until((v) => v.me.fuel >= 155, 12); yield* me.flyTo(930, 400, { secs: 6, near: 60, through: true }); yield* me.flyTo(1480, 390, { secs: 7, near: 60, through: true }); yield* me.land({ x: 1530, secs: 5 }); } for (let i = 0; i < 20; i++) { yield* me.driveTo(1540, { secs: 5 }); yield* me.wait(0.6); } }
