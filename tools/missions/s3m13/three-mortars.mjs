// For the time as well: three mortars, high over the hills, from the first second of the drive. Nine shells in the air tire flak and dome before one is there.
export const build = (b) => { b.part(-2, -4, 'mortar'); b.part(2, -4, 'mortar'); b.part(4, -1, 'mortar'); };
export function* play(me) {
  yield* me.together(me.driveTo(1090, { secs: 7 }), me.shootAt('Bastion', { shots: 80, secs: 7, angle: 55 }));
  yield* me.shootAt('Bastion', { shots: 80, secs: 60, angle: 55 });
}
