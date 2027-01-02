// For the money: one more cannon, always two rig lengths behind the friend and out of the storm, so that the friend takes the shells.
export const build = (b) => { b.part(-2, -4, 'cannon'); };
export function* play(me) {
  const alive = () => ['Hook', 'Cross'].filter((n) => !me.see().gone(n));
  while (alive().length && me.see().left > 1) {
    const v = me.see(), a = v.rig('Ally'), mine = Math.max(a ? a.x - 210 : 1550, (v.edge ? v.edge.left : 0) + 170);
    if (Math.abs(v.me.x - mine) > 80) yield* me.driveTo(mine, { secs: 3, near: 40 });
    yield* me.shootAt(alive()[0], { shots: 1, secs: 5 });
    yield* me.wait(0.05);
  }
}
