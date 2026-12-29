// Only one more gun, and from the far side: over there its shells arrive before it is near.
export const build = (b) => b.part(2, -4, 'cannon');
export function* play(me) { yield* me.driveTo(2350); for(;;){ yield* me.shootAt('Buzzard',{shots:1,secs:6}); yield* me.wait(.05);} }
