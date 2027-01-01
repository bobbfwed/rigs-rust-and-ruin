// What is counted when: real battles of bots, in rooms that change as the host changes them.

import { beforeAll, describe, expect, it } from 'vitest';
import type { Room } from '../../session/room';
import { memoryStore } from '../../session/store';
import { createMatch, createMission, finishCombat, startCombat, stepCombat } from '../../sim/index';
import { MISSIONS } from '../../sim/missions/index';
import type { Combat, MatchState } from '../../sim/index';
import { botPlan } from '../../bots/plan';
import type { KeyStore } from '../../session/store';
import { StatsBook } from '../book';
import { StatsDesk } from '../desk';

const setup = { map: 'ridge', seed: 77, seats: 3 } as Parameters<typeof createMatch>[0];
let first: MatchState;
beforeAll(() => { first = createMatch(setup); });

const fight = (s: MatchState): Combat => startCombat(s, s.rigs.map(r => (r.alive ? botPlan(s, r.seat, 'hard') : null)));
const room = (phase: Room['phase'], match: MatchState, id = 'x', more: Partial<Room> = {}): Room => ({ phase, match, battle: phase === 'battle' ? { id } : null, ...more }) as unknown as Room;
const page = (store: KeyStore = memoryStore()): { store: KeyStore; book: StatsBook; desk: StatsDesk } => { const book = new StatsBook(store); return { store, book, desk: new StatsDesk(book) }; };
/** One battle as a page sees it. */
function run(desk: StatsDesk, s: MatchState, id: string, seat: number | null = 0, solo = true, ticks = Infinity): MatchState {
  desk.look(room('battle', s, id), seat, solo);
  const c = fight(s);
  while (!c.done && c.tick < ticks) { stepCombat(c); desk.tick(c); }
  while (!c.done) stepCombat(c);
  return finishCombat(c);
}

describe('what goes into the book', () => {
  it('a battle and its match, once, with the strip and the table', () => {
    const { store, book, desk } = page();
    const after = run(desk, first, 'a');
    expect(book.empty).toBe(true);
    desk.look(room('planning', after), 0, true);
    const t = { ...book.totals };
    expect(t).toMatchObject({ played: 1, solo: 1, rounds: 1, survived: after.rigs[0]!.alive ? 1 : 0 });
    expect(t.shots).toBe(desk.last!.seats[0]!.shots);
    expect(t.won ?? 0).toBe(0);
    desk.look(room('planning', after), 0, true);
    expect(book.totals).toEqual(t);
    // The page is opened again, and the host plays the same round once more.
    const again = page(store);
    run(again.desk, first, 'b');
    again.desk.look(room('planning', after), 0, true);
    expect(again.book.totals).toEqual(t);
    expect(again.desk.table(after)!.rounds).toEqual([first.round]);
    // The next round belongs to the same match.
    const third = run(again.desk, after, 'c');
    again.desk.look(room('planning', third), 0, true);
    expect(again.book.totals).toMatchObject({ played: 1, rounds: 2 });
    expect(again.desk.table(third)!.rounds).toEqual([first.round, after.round]);
    expect(again.desk.table(third)!.seats[0]!.shots).toBe(again.book.totals.shots ?? 0);
  }, 60_000);

  it('a battle that the runner begins again after a lost link counts from its new start', () => {
    const one = page(), two = page();
    one.desk.look(room('battle', first), 0, false);
    const c = fight(first);
    for (let i = 0; i < 200; i++) { stepCombat(c); one.desk.tick(c); }
    const after = run(one.desk, first, 'x', 0, false);
    one.desk.look(room('planning', after), 0, false);
    run(two.desk, first, 'x', 0, false);
    two.desk.look(room('planning', after), 0, false);
    expect(one.book.totals).toEqual(two.book.totals);
    expect(one.book.totals).toMatchObject({ played: 1, code: 1 });
  }, 60_000);

  it('a battle that is broken off and fought again in a new room counts from its second start', () => {
    const one = page(), two = page();
    run(one.desk, first, 'x', 0, false, 200);
    one.desk.look(room('planning', first), 0, false);
    expect(one.book.empty).toBe(true);
    run(one.desk, first, 'y', 0, false, 200);
    const after = run(one.desk, first, 'z', 0, false);
    one.desk.look(room('planning', after), 0, false);
    run(two.desk, first, 'x', 0, false);
    two.desk.look(room('planning', after), 0, false);
    expect(one.book.totals).toEqual(two.book.totals);
  }, 60_000);

  it('a match that is won counts once as won, and only if its battles were played here', () => {
    const { store, book, desk } = page();
    const after = { ...run(desk, first, 'a', 0, false), over: true, winner: 0 } as MatchState;
    const end = room('finished', after, '', { public: true });
    desk.look(end, 0, false);
    desk.look(end, 0, false);
    expect(book.totals).toMatchObject({ played: 1, won: 1, openWon: 1 });
    const again = page(store);
    again.desk.look(end, 0, false);
    expect(again.book.totals.won).toBe(1);
    const guest = page();
    guest.desk.look(end, 0, false);
    expect(guest.book.empty).toBe(true);
  }, 30_000);

  it('who only watches counts nothing, but has the table', () => {
    const { book, desk } = page();
    const after = run(desk, first, 'a', null, false);
    desk.look(room('planning', after), null, false);
    expect(book.empty).toBe(true);
    expect(desk.table(after)!.seats).toHaveLength(3);
  }, 30_000);

  it('leaving in the middle counts what was done, leaving at once counts nothing', () => {
    const early = page(), late = page();
    run(early.desk, first, 'a', 0, true, 60);
    early.desk.stop();
    early.desk.look(null, null, false);
    expect(early.book.empty).toBe(true);
    run(late.desk, first, 'a', 0, true, 400);
    late.desk.stop();
    late.desk.look(null, null, false);
    expect(late.book.totals).toMatchObject({ played: 1, rounds: 1 });
  }, 60_000);

  it('a try at a mission is counted by its battle, and played again it is another one', () => {
    const { book, desk } = page();
    const before = { ...createMission(MISSIONS[0]!.id), round: 1 };
    for (const [id, won] of [['a', false], ['b', true]] as const) {
      const after = run(desk, before, id);
      desk.look(room('planning', { ...after, last: { ...after.last!, won } }, ''), 0, true);
    }
    expect(book.totals).toMatchObject({ tries: 2, missionWon: 1 });
    expect(book.totals.played ?? 0).toBe(0);
    expect(desk.table(before)).toBeNull();
  }, 60_000);

  it('a cog counts only when the player did not have it yet, and a lost try brings none', () => {
    let have = 0;
    const book = new StatsBook(memoryStore()), desk = new StatsDesk(book, () => have), before = { ...createMission(MISSIONS[0]!.id), round: 1 };
    const tries: [string, boolean, [boolean, boolean, boolean, boolean], number][] = [['a', false, [false, true, false, false], 0], ['b', true, [true, true, false, false], 2], ['c', true, [true, true, false, true], 3], ['d', true, [true, true, false, false], 3]];
    for (const [id, won, cogs, sum] of tries) {
      const after = run(desk, before, id);
      // (The campaign has written it down before the statistics hear of it, as in the controller.)
      if (won) cogs.forEach((on, i) => { if (on) have |= 1 << i; });
      desk.look(room('planning', { ...after, last: { ...after.last!, won, cogs } }, ''), 0, true);
      expect(book.totals.cogs ?? 0).toBe(sum);
    }
    expect(book.totals).toMatchObject({ tries: 4, missionWon: 3 });
  }, 60_000);
});
