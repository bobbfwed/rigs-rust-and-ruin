// For the clock, another way: a bare frame on small wheels with two tanks, a step of the engine, a hop over the hole in the floor, and a second go at a step that was missed.
export const build = (b) => {
  b.unpart(4, 3); b.unpart(-4, 3);
  for (const s of [1, -1]) {
    b.cut(2*s,2,4*s,3); b.cut(2*s,0,4*s,3); b.cut(4*s,-1,2*s,0); b.cut(2*s,-2,4*s,-1);
  }
  b.cut(2,-4,2,-2); b.cut(-2,-4,-2,-2); b.cut(2,-4,0,-2); b.cut(-2,-4,0,-2); b.cut(0,-5,0,-2);
  b.part(-2, 2, 'wheel'); b.part(2, 2, 'wheel');
  b.tune('engine'); b.part(-2, -2, 'tank'); b.part(2, -2, 'tank');
};
export function* play(me) {
  const down = function* () {
    me.hold('right');
    yield* me.until((v) => v.me.y > 840 && v.me.onGround, 10);
    yield* me.until((v) => v.me.y > 1000 && v.me.onGround, 6);
    me.release(); me.hold('left');
    yield* me.until((v) => v.me.y > 1200 && v.me.onGround, 6);
    me.release(); me.hold('right');
    yield* me.until((v) => v.me.y > 1440, 6);
  };
  yield* down();
  me.note('down at ' + me.see().me.x + ' ' + me.see().me.y);
  yield* me.until((v) => v.me.x > 2110, 10);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 2450, 5);
  const step = function* (edge) {          // over the step at edge, with a run-up
    yield* me.until((v) => v.me.x > edge - 280, 12);
    yield* me.hop();
    for (let i = 0; i < 6; i++) {
      if (yield* me.until((v) => v.me.x > edge + 5, 2.6)) return;
      me.note('not over ' + edge + ', at ' + me.see().me.x);
      me.release('right'); me.hold('left');
      yield* me.until((v) => v.me.x < edge - 75, 2);
      me.release('left');
      yield* me.until((v) => v.me.fuel > 75 && Math.abs(v.me.vx) < 20, 6);
      me.hold('up'); yield* me.wait(0.9);
      me.hold('right'); yield* me.wait(0.1);
      me.release('up');
    }
  };
  me.hold('right');
  yield* step(3500); yield* step(3800); yield* step(4100);
  yield* me.until((v) => v.me.x > 4600, 15);
  me.release();
  yield* me.wait(3);
}
