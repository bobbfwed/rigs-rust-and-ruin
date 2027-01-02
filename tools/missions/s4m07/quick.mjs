// The same rig for the time (a curve): off the ground while it still rolls, and over the edge in one go.
export const build = (b) => {
  b.beam(7, 3, 10, 3, 'steel'); b.beam(12, -1, 10, 3, 'steel');
  b.part(0, 2, 'thruster'); b.part(2, 2, 'thruster'); b.part(10, 3, 'thruster'); b.part(-2, 0, 'tank');
  b.part(-2, -2, 'tank');
};
export function* play(me) { const s = () => me.see().me; for (let n = 0; n < 5 && s().x < 1110; n++) { if (n) yield* me.until((v) => v.me.fuel >= 200, 14); me.hold('right'); yield* me.until((v) => v.me.x > 640, 6); yield* me.flyTo(1000, 420, { secs: 5, near: 90, through: true }); yield* me.flyTo(1470, 400, { secs: 5, near: 70, through: true }); yield* me.land({ x: 1490, secs: 4 }); if (s().x < 1110) yield* me.driveTo(900, { secs: 7 }); } for (let i = 0; i < 20; i++) { yield* me.driveTo(1500, { secs: 5 }); yield* me.wait(0.6); } }
