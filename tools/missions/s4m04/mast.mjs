// A bridge with feet beside the cradle, and a mast of timber on it for the high cog. The truck has to get through the mast: timber folds under its front axle, and a mast of steel stops it. A rig cog.
export const build = (b) => {
  b.beam(-2, 2, -6, 2, 'steel'); b.beam(2, 2, 6, 2, 'steel'); b.beam(-2, -2, -6, 2, 'steel'); b.beam(2, -2, 6, 2, 'steel');
  b.beam(-6, 2, -4, -3, 'steel'); b.beam(6, 2, 4, -3, 'steel'); b.beam(-4, -3, 4, -3, 'steel'); b.beam(-2, 2, -4, -3, 'steel'); b.beam(2, 2, 4, -3, 'steel');
  b.beam(-4, -3, -7, -3, 'steel'); b.beam(4, -3, 7, -3, 'steel'); b.beam(-6, 2, -7, -3, 'steel'); b.beam(6, 2, 7, -3, 'steel');
  b.beam(4, -3, 5, -9, 'timber'); b.beam(7, -3, 5, -9, 'timber');
};
export function* play(me) { yield* me.wait(1); for (let i = 0; i < 3 && !me.see().gone('cog2'); i++) { yield* me.hop(100); yield* me.wait(2.2); } yield* me.until((v) => (v.rig('Truck')?.x ?? 0) > 2100, 90); yield* me.wait(8); }
