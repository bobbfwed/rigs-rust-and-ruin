// A better engine and a scattergun beside the cannon, both turned to the right: first under the mines for the cog, and then away from them, always shooting backward.
export const build = (b) => {
  b.tune('engine');
  b.unpart(0, -5); b.part(0, -5, 'cannon', 30);
  b.part(2, -4, 'scatter', 30);
};
export function* play(me) {
  const foes = () => { const v = me.see(); return v.rigs.filter((r) => !v.gone(r.name)).sort((a, b) => a.x - b.x); };
  const fire = function* () { me.hold('fire'); yield* me.wait(0.1); me.release('fire'); yield* me.wait(0.5); };
  me.hold('right');
  yield* me.until((v) => v.gone('cog1') || v.me.x > 2530, 8);
  me.release();
  me.hold('left');
  // On the way back the mines, as soon as two of them are close. (From there a shell needs the arrow some 11 degrees up.)
  me.aim(9, 95);
  yield* me.until((v) => v.me.x < 2330, 8);
  for (let t = 0; t < 60 && !me.see().gone('mine1'); t++) {
    const v = me.see(), d = 2500 - v.me.x;
    if (v.me.x < 2150) me.release('left');
    if (t % 4 === 0) me.aim(Math.atan2(v.me.y - 730 + d * d / 9000, d) * 180 / Math.PI, 95);
    if (d > 170 && v.me.ready && foes().some((r) => r.x > 2490 && r.x < 2690)) yield* fire();
    yield* me.wait(0.1);
  }
  // The last one has to push the wrecks out of its way first. In the tunnel it is waited for; if it stays away, the cannon fetches it from where its pellets do not reach.
  yield* me.until((v) => v.me.x < 1640, 8);
  me.release();
  yield* me.aimAt({ x: 1950, y: 680 });
  yield* me.until((v) => v.me.ready && foes().some((r) => r.x > 1940 && r.x < 2110), 30);
  yield* fire();
  while (foes().length) {
    const r = foes()[0], d = r.x - me.see().me.x;
    if (d < 340) { me.hold('left'); yield* me.until((q) => q.me.x < 1480 || (foes()[0]?.x ?? 9999) - q.me.x > 420, 4); me.release(); }
    else if (d > 620) yield* me.driveTo(r.x - 440, { hops: false, secs: 4 });
    yield* me.shootAt(r.name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
