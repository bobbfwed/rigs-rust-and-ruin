// The host's page goes away in the middle of a live round: the battle goes on by the clock, another page takes
// it over with the same list of acts, and everybody ends with the same result.

import { describe, expect, it } from 'vitest';
import { planOf } from '../../session/__tests__/helpers';
import type { FakeBattle } from '../../session/fakeRules';
import { fakeRules } from '../../session/fakeRules';
import type { GameRules } from '../../session/rules';
import { pass, playingTable, pump, settled } from './helpers';

const rules: GameRules<FakeBattle> = { ...fakeRules, combatDone: b => b.tick >= 20 * 60 };

describe('a live round whose host closes the page', () => {
  it('goes on for the others where it was, and they still act', async () => {
    const w = await playingTable(3, { live: true, planMs: 0 }, {}, { rules });
    const [host, bea, cy] = w.rooms as [typeof w.rooms[0] & object, typeof w.rooms[0] & object, typeof w.rooms[0] & object];
    for (const r of w.rooms) await settled(w, r.client.setReady(true, planOf(1)));
    await pump(w.hub, w.clock, () => cy.runner.running && bea.runner.running);
    cy.client.act({ t: 'drive', dir: 1 });
    await pass(w, 3000);
    expect(bea.client.room!.battle!.live).toHaveLength(1);
    const { id } = bea.client.room!.battle!;
    const begun = w.clock.now() - 3000;
    host.setPageLeaving(true);
    await pass(w, 100);
    w.hub.kill(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.status === 'online' && cy.client.status === 'joined');
    await pass(w, 300);
    const now = ((w.clock.now() - begun) * 60) / 1000;
    for (const r of [bea, cy]) {
      expect(r.client.room!.battle!.id).toBe(id);
      expect(Math.abs(r.runner.ticks - now)).toBeLessThan(40);
    }
    cy.client.act({ t: 'fire', part: 0 as never, angle: 30, power: 50 });
    bea.client.act({ t: 'drive', dir: -1 });
    await pass(w, 500);
    const live = bea.hostSession!.room.battle!.live;
    // Let go when the old host was lost, pressed again on the way back; then the new acts.
    expect(live.map(i => [i.seat, i.act.t])).toEqual([[2, 'drive'], [2, 'drive'], [2, 'drive'], [1, 'drive'], [2, 'fire']]);
    await pump(w.hub, w.clock, () => bea.client.room!.match!.round === 2 && cy.client.room!.match!.round === 2);
    expect(bea.hostSession!.records).toEqual([]);
    expect((cy.runner.last as FakeBattle).did).toEqual((bea.runner.last as FakeBattle).did);
    for (const r of w.rooms) r.leave();
  }, 30_000);
});
