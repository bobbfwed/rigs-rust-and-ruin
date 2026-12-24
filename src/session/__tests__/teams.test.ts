// Two teams: who is in which, when the match may start, who has won, and messages only a team gets.

import { describe, expect, it } from 'vitest';
import type { MatchState } from '../../sim/types';
import { acceptRoom } from '../acceptRoom';
import { betScores } from '../bets';
import { fakeRules } from '../fakeRules';
import type { Room } from '../room';
import type { GameRules } from '../rules';
import { allReady, join, must, newLobby, settle, table, takeOver, until } from './helpers';

const teamsOf = (r: Room): number[] => r.seats.map(s => s.team);

describe('teams in the lobby', () => {
  it('are dealt out alternately; new seats join the smaller one; everybody is asked again', async () => {
    const t = await table(4, {}, { start: false });
    for (const j of t.p) must(await j.client.setReady(true));
    expect(t.host.room.settings.teams).toBe(false);
    must(await t.me.configure({ teams: true }));
    expect(teamsOf(t.host.room)).toEqual([0, 1, 0, 1]);
    expect(t.host.room.seats.slice(1).some(s => s.ready)).toBe(false);
    must(await t.me.setTeam(1, 0));
    must(await t.me.configure({ playerCount: 6 }));
    expect(teamsOf(t.host.room)).toEqual([0, 0, 0, 1, 1, 1]);
    must(await t.me.configure({ teams: false }));
    must(await t.me.configure({ teams: true }));
    expect(teamsOf(t.host.room)).toEqual([0, 1, 0, 1, 0, 1]);
  });

  it('a player moves only themselves, the host everybody; whoever made the change stays ready', async () => {
    const t = await table(3, { teams: true }, { start: false });
    const [bea, cy] = [t.p[0]!.client, t.p[1]!.client];
    for (const c of [bea, cy]) must(await c.setReady(true));
    must(await bea.setTeam(1, 0));
    expect(teamsOf(t.host.room)).toEqual([0, 0, 0]);
    expect(t.host.room.seats.map(s => s.ready)).toEqual([false, true, false]);
    expect(await bea.setTeam(2, 1)).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    must(await t.me.setTeam(2, 1));
    expect(teamsOf(t.host.room)).toEqual([0, 0, 1]);
    must(await t.me.configure({ teams: false }));
    expect(await bea.setTeam(1, 1)).toMatchObject({ ok: false, error: { code: 'NO_TEAMS' } });
  });

  it('nobody starts against an empty team; a seat keeps its team when who sits there changes', async () => {
    const l = await newLobby({ settings: { playerCount: 2, teams: true, live: false } });
    must(await l.me.setSeat(1, 'bot', 'easy'));
    expect(teamsOf(l.host.room)).toEqual([0, 1]);
    must(await l.me.setTeam(0, 1));
    expect(await l.me.start()).toMatchObject({ ok: false, error: { code: 'TEAM_EMPTY', message: 'Both teams need at least one player.' } });
    must(await l.me.setSeat(1, 'open'));
    expect(teamsOf(l.host.room)).toEqual([1, 1]);
    must(await l.me.setTeam(1, 0));
    must(await l.me.setSeat(1, 'bot', 'easy'));
    must(await l.me.start());
    expect(l.host.room.match).toMatchObject({ teams: [1, 0] });
    expect(l.host.room.match!.live).toBeUndefined();
  });

  it('live rounds are the default, and go to the match', async () => {
    const l = await newLobby({ settings: { playerCount: 2 } });
    expect(l.host.room.settings.live).toBe(true);
    expect(await l.me.configure({ live: 1 as never })).toMatchObject({ ok: false, error: { code: 'BAD_SETTINGS' } });
    must(await l.me.configure({ live: false }));
    expect(l.host.room.settings.live).toBe(false);
    must(await l.me.configure({ live: true }));
    must(await l.me.setSeat(1, 'bot', 'easy'));
    must(await l.me.start());
    expect(l.host.room.match).toMatchObject({ live: true });
    expect(l.host.room.match!.teams).toBeUndefined();
    expect(acceptRoom(JSON.parse(JSON.stringify(l.host.room)))).toEqual(l.host.room);
  });
});

describe('a team wins', () => {
  /** Seats 1 and 3 lose everything in the first battle. */
  const quick: GameRules = {
    ...fakeRules as GameRules,
    finishCombat: (b): MatchState => {
      const s = structuredClone((b as { before: MatchState }).before);
      for (const r of s.rigs) if (r.seat % 2 === 1) Object.assign(r, { alive: false, core: 0, outRound: s.round });
      return { ...s, round: s.round + 1, over: true, winner: 0, winnerTeam: 0 };
    },
  };
  it('the log names its members, and a bet on any of them was right', async () => {
    const t = await table(4, { teams: true }, { rules: quick, join: { rules: quick } });
    await allReady([t.me, ...t.p.map(j => j.client)]);
    await until(t.host, t.sched, r => r.phase === 'finished');
    expect(t.host.room.log.at(-1)!.text).toBe('Team A wins the match: Ann, Cy.');
    const bets = [{ round: 1, seat: 1, on: 2 }, { round: 1, seat: 3, on: 1 }];
    expect(betScores({ match: t.host.room.match, bets })).toEqual([{ seat: 1, right: 1, of: 1 }, { seat: 3, right: 0, of: 1 }]);
  });
});

describe('messages to the team', () => {
  it('reach its members only, also those who come later, and stay secret after a change of host', async () => {
    const t = await table(4, { teams: true });
    const [bea, cy, dee] = t.p as [typeof t.p[0] & object, typeof t.p[0] & object, typeof t.p[0] & object];
    expect(cy.client.sendChat('left side', true)).toBe('sent');
    expect(bea.client.sendChat('hello all')).toBe('sent');
    expect(dee.client.sendChat('we go right', true)).toBe('sent');
    await settle();
    const texts = (r: Room | null): string[] => r!.chat.map(e => e.text);
    expect(texts(t.me.room)).toEqual(['left side', 'hello all']);
    expect(t.me.room!.chat[0]).toMatchObject({ seat: 2, team: 0 });
    expect(texts(cy.client.room)).toEqual(['left side', 'hello all']);
    expect(texts(bea.client.room)).toEqual(['hello all', 'we go right']);
    expect(texts(dee.client.room)).toEqual(['hello all', 'we go right']);
    expect([...cy.client.ownChat]).toEqual([1]);
    must(await bea.client.sync());
    expect([bea, dee].some(j => j.heard.some(m => m.includes('left side')))).toBe(false);
    expect(cy.heard.some(m => m.includes('we go right'))).toBe(false);
    // Somebody without a seat reads what everybody reads.
    dee.clientEnd.close();
    await settle();
    const zed = join(t.host, 'Zed');
    await settle();
    expect(texts(zed.client.room)).toEqual(['hello all']);
    expect(zed.client.sendChat('psst', true)).toBe('sent');
    await settle();
    expect(texts(t.host.room)).not.toContain('psst');
    // The next host knows its own team's messages, and keeps them to that team.
    cy.heard.length = 0;
    const host = await takeOver(t.host, bea, [cy]);
    expect(texts(host.room)).toEqual(['hello all', 'we go right']);
    expect(texts(cy.client.room)).toEqual(['hello all']);
    expect(cy.heard.some(m => m.includes('we go right'))).toBe(false);
  });

  it('do not follow somebody who changes sides, and are not lost by it either', async () => {
    const t = await table(4, { teams: true }, { start: false });
    const [bea, cy, dee] = t.p as [typeof t.p[0] & object, typeof t.p[0] & object, typeof t.p[0] & object];
    const texts = (r: Room | null): string[] => r!.chat.map(e => e.text);
    t.me.sendChat('they are weak on the left', true);
    await settle();
    must(await bea.client.setTeam(1, 0));
    expect(texts(bea.client.room)).toEqual([]);
    must(await cy.client.setTeam(2, 1));
    expect(texts(cy.client.room)).toEqual(['they are weak on the left']);
    dee.client.sendChat('welcome', true);
    await settle();
    expect(texts(cy.client.room)).toEqual(['they are weak on the left', 'welcome']);
    // The same person after a reload still has theirs; somebody new in that seat has none.
    const again = join(t.host, 'Cy');
    await settle();
    expect(texts(again.client.room)).toEqual(['they are weak on the left', 'welcome']);
    must(await t.me.kick(2));
    const zed = join(t.host, 'Zed');
    await settle();
    expect(zed.client.seat).toBe(2);
    expect(texts(zed.client.room)).toEqual([]);
    expect([bea, zed].some(j => j.heard.some(m => m.includes('weak on the left')))).toBe(false);
    // Taken over in the lobby: nobody can say who had what, so nobody but the new host has it.
    dee.client.sendChat('still here?', true);
    await settle();
    const host = await takeOver(t.host, dee, [bea]);
    must(await bea.client.setTeam(1, 1));
    expect(texts(dee.client.room)).toEqual(['welcome', 'still here?']);
    expect(texts(bea.client.room)).toEqual([]);
    expect(host.room.seats[1]!.team).toBe(1);
  });

  it('a new host gives message numbers out again: nobody takes another\'s message for their own', async () => {
    const t = await table(4, { teams: true });
    const [bea, cy, dee] = t.p as [typeof t.p[0] & object, typeof t.p[0] & object, typeof t.p[0] & object];
    cy.client.sendChat('one', true);
    cy.client.sendChat('two', true);
    await settle();
    expect([...cy.client.ownChat]).toEqual([1, 2]);
    await takeOver(t.host, bea, [cy, dee]);
    bea.client.sendChat('the host is gone, I took over');
    await settle();
    expect(cy.client.room!.chat.at(-1)).toMatchObject({ id: 1, seat: 1 });
    expect([...cy.client.ownChat]).toEqual([]);
    expect([...bea.client.ownChat]).toEqual([1]);
  });

  it('are refused where there are no teams', async () => {
    const t = await table(2);
    const said: string[] = [];
    t.p[0]!.client.onChatRefused(r => said.push(r.code));
    t.p[0]!.client.sendChat('only us', true);
    await settle();
    expect(said).toEqual(['NO_TEAMS']);
    expect(t.host.room.chat).toEqual([]);
  });
});
