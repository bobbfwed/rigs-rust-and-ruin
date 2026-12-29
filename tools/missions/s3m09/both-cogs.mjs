// The bare cradle with two tanks again: under the second shelf for one cog, along the first for the other, a rest there, and on.
export const build = (b) => {
  b.unpart(0, -5);
  b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); });
  b.cut(0, -2, 0, -5);
  b.part(0, 2, 'thruster'); b.mirror((m) => m.part(2, -2, 'tank'));
};
/** The shelves from below: their height, and on which side of the gap they lie. */
const SHELVES = [[1140, 1], [780, -1], [420, 1]], GAP = 880, OUT = 250, REST = 0.8;
export function* play(me) {
  while (me.see().me.flies) {
    const v = me.see(), { x, y, onGround, fuel, fuelMost, airSeconds } = v.me;
    const i = SHELVES.findIndex(([top, side]) => y > top - 100 && !(y < top && (x - GAP) * side > 20));
    if (i < 0 && x > 1130) { yield* me.land({ x: 1250 }); return; }
    if (i < 0) { yield* me.flyTo(1220, 260, { secs: 2, near: 60, through: true }); yield* me.wait(0.05); continue; }
    const [top, side] = SHELVES[i], past = GAP - side * OUT;
    // (Bumped into a shelf from below: let go, and drop away from it.)
    if (onGround && (v.ground(x, y) ?? 9999) > y + 70) { me.release(); yield* me.wait(0.4); }
    // Hardly any fuel left: down while there is some, and not only when there is none.
    else if (!onGround && airSeconds < 3 && Math.abs(x - GAP) > 60) yield* me.land();
    else if (onGround && fuel < fuelMost * REST && v.edge.floor > y + 150) { me.release(); yield* me.until((q) => !q.me.onGround || q.me.fuel >= q.me.fuelMost * 0.95 || q.edge.floor < y + 130, 14); }
    // The first cog on the way to the left, over the floor and under the second shelf; the second at the far end of the first shelf.
    else if (i === 0 && !v.gone('cog1') && onGround && y > 1400) { yield* me.flyTo(260, 1200, { secs: 8, near: 60 }); yield* me.flyTo(260, 965, { secs: 7, near: 30 }); yield* me.flyTo(330, 1070, { secs: 4, near: 60 }); yield* me.flyTo(620, 1080, { secs: 5, near: 60, through: true }); }
    // (Over the first shelf low to its far end, and down for a rest beside the cog.)
    else if (i === 1 && !v.gone('cog2') && x > 900 && v.edge.floor > 1200) { yield* me.flyTo(1500, 1030, { secs: 7, near: 60 }); yield* me.land({ x: 1565 }); }
    else if ((past - x) * side < -80) yield* me.flyTo(past, top + 180, { secs: 4, near: 70, through: true });
    else yield* me.flyTo(past, top - 170, { secs: 4, near: 60, through: true });
    yield* me.wait(0.05);
  }
}
