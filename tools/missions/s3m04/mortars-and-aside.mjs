// Two mortars beside the mouth, almost straight up, and a few steps aside after every volley, because the answer comes down where one stood.
export const build = (b) => { b.part(4, -1, 'mortar', 80); b.part(-4, -1, 'mortar', 80); };
export function* play(me) {
  for (let i = 0; i < 20 && me.see().rig('Mole'); i++) {
    yield* me.driveTo(i % 2 ? 1330 : 1440, { hops: false, secs: 4 });
    yield* me.shootAt('Mole', { shots: 1, secs: 8, angle: 78 });
  }
}
