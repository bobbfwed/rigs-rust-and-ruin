// Not at the Duck, but at the thin place of the earth it sits on: that breaks, and all of it goes down.
export function* play(me) {
  yield* me.driveTo(1180);
  for (let i = 0; i < 12 && !me.see().gone('Duck'); i++) {
    yield* me.shootAt({ x: 1762, y: 642 }, { shots: 1, secs: 6 });
    yield* me.driveTo(i % 2 ? 1180 : 1250, { secs: 2 });
  }
}
