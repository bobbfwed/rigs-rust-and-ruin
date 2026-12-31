// A solo match outlives its page: kept at every planning phase, offered in the menu, gone when it is over.

import { describe, expect, it } from 'vitest';
import { planOf } from '../../session/__tests__/helpers';
import type { KeyStore } from '../../session/store';
import { memoryStore } from '../../session/store';
import { SOLO_KEY } from '../soloSave';
import type { AppWorld, Device } from './helpers';
import { device, run, until, world } from './helpers';

const round = (d: Device): number => d.ctrl.room?.match?.round ?? 0;

/** Ann in a solo match against two bots, planning its first round. */
async function solo(identity: KeyStore = memoryStore(), planMs = 0): Promise<{ w: AppWorld; a: Device }> {
  const w = world();
  const a = device(w, { name: 'Ann', identity });
  await run(w, a.ctrl.solo());
  await run(w, a.ctrl.configure({ playerCount: 3, planMs }));
  await run(w, a.ctrl.start());
  await until(w, () => a.ctrl.screen === 'game');
  return { w, a };
}
/** The page is opened again: a new controller with what the device has kept. */
const reopen = (a: Device, app?: string): { w: AppWorld; b: Device } => { const w = world(); return { w, b: device(w, { identity: a.identity, ...(app ? { app } : {}) }) }; };

async function toRound2(w: AppWorld, a: Device): Promise<void> {
  a.ctrl.setDraft(planOf(1));
  await run(w, a.ctrl.setReady(true));
  await until(w, () => round(a) === 2 && a.ctrl.room!.phase === 'planning');
}

describe('a solo match that outlives its page', () => {
  it('goes on at the planning phase of its round, with the plan made so far', async () => {
    const { w, a } = await solo();
    expect(a.ctrl.savedSolo).toMatchObject({ round: 1, bots: 2 });
    await toRound2(w, a);
    a.ctrl.setDraft(planOf(7));
    a.ctrl.pageVisibility(true); // the phone may throw it away from here on
    const { w: w2, b } = reopen(a);
    expect(b.ctrl.screen).toBe('menu');
    expect(b.ctrl.savedSolo).toMatchObject({ round: 2, bots: 2 });
    await run(w2, b.ctrl.continueSolo());
    expect(b.ctrl.state).toMatchObject({ solo: true, error: null, notice: null });
    expect(b.ctrl.room).toMatchObject({ phase: 'planning', deadline: null });
    expect(b.ctrl.room!.match).toEqual(a.ctrl.room!.match);
    expect(b.ctrl.room!.seats.map(s => [s.name, s.kind, s.color])).toEqual(a.ctrl.room!.seats.map(s => [s.name, s.kind, s.color]));
    expect(b.ctrl.room!.log.some(l => l.text.includes('took over'))).toBe(false);
    expect(b.ctrl.state.online!.client.draft).toEqual(planOf(7));
    expect(await run(w2, b.ctrl.setReady(true))).toBe(true);
    await until(w2, () => round(b) === 3 || b.ctrl.room!.phase === 'finished');
  });

  it('keeps the gravity and the payout of the match', async () => {
    const w = world();
    const a = device(w, { name: 'Ann', identity: memoryStore() });
    await run(w, a.ctrl.solo());
    await run(w, a.ctrl.configure({ playerCount: 2, planMs: 0, gravity: 'fading', payout: 3 }));
    await run(w, a.ctrl.start());
    await until(w, () => a.ctrl.screen === 'game');
    a.ctrl.pageVisibility(true);
    const { w: w2, b } = reopen(a);
    await run(w2, b.ctrl.continueSolo());
    expect(b.ctrl.room!.settings).toMatchObject({ gravity: 'fading', payout: 3 });
    expect(b.ctrl.room!.match).toEqual(a.ctrl.room!.match);
  });

  it('a battle cut short is played again from its planning phase, with the full time', async () => {
    const { w, a } = await solo(memoryStore(), 90_000);
    a.ctrl.setDraft(planOf(4));
    await run(w, a.ctrl.setReady(true, planOf(5)));
    await until(w, () => a.ctrl.room!.phase === 'battle');
    const { w: w2, b } = reopen(a);
    await run(w2, b.ctrl.continueSolo());
    expect(b.ctrl.room).toMatchObject({ phase: 'planning', match: { round: 1 } });
    expect(b.ctrl.room!.seats[0]!.ready).toBe(false);
    expect(b.ctrl.state.online!.client.draft).toEqual(planOf(5));
    expect(b.ctrl.msLeft(b.ctrl.room!.deadline)).toBeGreaterThan(175_000);
  });

  it('is gone once it is over, left on purpose or thrown away, but not by a look into a new lobby', async () => {
    const over = await solo();
    for (let r = 1; over.a.ctrl.room!.phase !== 'finished' && r < 60; r++) {
      if (over.a.ctrl.room!.match!.rigs[0]!.alive) await run(over.w, over.a.ctrl.setReady(true, planOf(r)));
      await until(over.w, () => round(over.a) > r || over.a.ctrl.room!.phase === 'finished');
    }
    expect(over.a.identity.get(SOLO_KEY)).toBeNull();

    const { a } = await solo();
    const { w: w2, b } = reopen(a);
    await run(w2, b.ctrl.solo());
    expect(b.ctrl.screen).toBe('lobby');
    b.ctrl.leave();
    expect(b.ctrl.savedSolo).not.toBeNull();
    await run(w2, b.ctrl.continueSolo());
    b.ctrl.leave();
    expect(b.ctrl.savedSolo).toBeNull();
    expect(a.identity.get(SOLO_KEY)).toBeNull();

    const other = (await solo()).a;
    other.ctrl.dropSolo();
    expect(other.identity.get(SOLO_KEY)).toBeNull();
  });

  it('drops without a word what is broken, too old or of another build', async () => {
    const { a } = await solo();
    const good = a.identity.get(SOLO_KEY)!;
    const other = reopen(a, 'test+other').b;
    expect(other.ctrl.savedSolo).toBeNull();
    expect(other.ctrl.state.error).toBeNull();
    expect(a.identity.get(SOLO_KEY)).toBeNull();
    const saved = JSON.parse(good) as { room: { match: object } };
    const bad = ['', '{', 'null', '[]', good.slice(0, -40), JSON.stringify({ ...saved, v: 0 }), JSON.stringify({ ...saved, seat: 1 }), JSON.stringify({ ...saved, room: { ...saved.room, match: { ...saved.room.match, rigs: [] } } })];
    for (const text of bad) {
      a.identity.set(SOLO_KEY, text);
      expect(reopen(a).b.ctrl.savedSolo, text.slice(0, 40)).toBeNull();
      expect(a.identity.get(SOLO_KEY)).toBeNull();
    }
    a.identity.set(SOLO_KEY, good);
    expect(reopen(a).b.ctrl.savedSolo).not.toBeNull();
  });

  it('a device without room for it plays on', async () => {
    const store = memoryStore();
    const full: KeyStore = { ...store, set: (k, v) => { if (k === SOLO_KEY) throw new Error('QuotaExceededError'); return store.set(k, v); } };
    const { w, a } = await solo(full);
    await toRound2(w, a);
    expect(store.get(SOLO_KEY)).toBeNull();
  });

  it('a match with other people is never kept', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await run(w, a.ctrl.host());
    await run(w, a.ctrl.configure({ playerCount: 2, planMs: 0 }));
    await run(w, b.ctrl.join(a.ctrl.state.online!.code));
    for (const d of [a, b]) await run(w, d.ctrl.setReady(true));
    await run(w, a.ctrl.start());
    await until(w, () => b.ctrl.screen === 'game');
    for (const d of [a, b]) { d.ctrl.pageVisibility(true); expect(d.identity.get(SOLO_KEY)).toBeNull(); }
  });
});
