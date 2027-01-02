// A rehearsal holds one rig alone, and what it shows has to be what happens in the battle, whichever seat the player has.
import { describe, expect, it } from 'vitest';
import { createMatch, standing } from '../index';
import { aloneAndAll, orders } from './matchHelpers';

describe('a rehearsal and the battle of all rigs', () => {
  it('go the same way for every seat, also over an edge where it is balanced in the air', () => {
    const fell = [0, 0, 0, 0];
    for (const map of ['terraces', 'shelf', 'quarry', 'longgorge', 'yard', 'hollow']) for (let seat = 0; seat < 4; seat++) for (const dir of [1, -1] as const) {
      const s = createMatch({ map, seed: 2, seats: 4 });
      const got = aloneAndAll(s, seat, orders({ t: 'drive', at: 30, len: 700, dir }));
      expect(got.differs, `${map}, seat ${seat}, ${dir > 0 ? 'right' : 'left'}`).toBe(-1);
      if (got.flew >= 10 && got.y > standing(s, s.rigs[seat]!).y + 80) fell[seat]!++;
    }
    for (const n of fell.slice(1)) expect(n).toBeGreaterThan(0);
  });

  it('level a rig in the same ticks, by order and by every device', () => {
    for (const gear of ['gyro', 'jets', 'legs'] as const) for (const seat of [1, 2, 3]) {
      const s = createMatch({ map: 'quarry', seed: 4, seats: 4 });
      s.rigs[seat]!.gear = gear;
      expect(aloneAndAll(s, seat, orders({ t: 'drive', at: 10, len: 400, dir: 1 }, { t: 'level', at: 60 }, { t: 'level', at: 400 })).differs, `${gear}, seat ${seat}`).toBe(-1);
    }
  });
});
