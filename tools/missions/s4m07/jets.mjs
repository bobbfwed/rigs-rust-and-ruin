// Three thrusters under the Core, where they do not belong, and jets that hold the rig level all the same.
export const build = (b) => {
  b.part(-2, 2, 'thruster'); b.part(0, 2, 'thruster'); b.part(2, 2, 'thruster');
  b.gear('jets');
};
export function* play(me) { const s = () => me.see().me; for (let n = 0; n < 5 && s().x < 1110; n++) { yield* me.driveTo(900, { secs: 7 }); const full = s().tank ?? 160; yield* me.until((v) => v.me.fuel >= 155, 12); yield* me.flyTo(930, 400, { secs: 6, near: 60, through: true }); yield* me.flyTo(1480, 390, { secs: 7, near: 60, through: true }); yield* me.land({ x: 1530, secs: 5 }); } for (let i = 0; i < 20; i++) { yield* me.driveTo(1540, { secs: 5 }); yield* me.wait(0.6); } }
