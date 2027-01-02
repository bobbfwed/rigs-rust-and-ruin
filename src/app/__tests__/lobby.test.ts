// The lobby's words and small decisions: what is still needed, the settings in words, colour choices,
// and when the host's "Remove player" is offered.

import { describe, expect, it } from 'vitest';
import type { Room, Seat } from '../../session/room';
import { newLobbyRoom } from '../../session/room';
import { kickedText } from '../controller';
import { canRemovePlayer, clockText, colorChoices, durationWords, graceWords, listNames, lobbyInfo, lobbySettingLines, planTimeWords, removePlayerQuestion, stepValue, GRACE_STEPS } from '../lobby';

/** Ann (host), Bea, a bot, Cy; everyone connected. */
function room(patch: Record<number, Partial<Seat>> = {}, extra: Partial<Room> = {}): Room {
  const r = newLobbyRoom('ROOMA', 'Ann');
  const who = [['human', 'Ann'], ['human', 'Bea'], ['bot', 'Medium Bot'], ['human', 'Cy']] as const;
  const seats = r.seats.map((s, i) => ({ ...s, kind: who[i]![0], name: who[i]![1], connected: who[i]![0] === 'human', ...patch[i] }));
  return { ...r, seats, ...extra };
}

describe('what the lobby still needs', () => {
  it('names open seats, absent players and who is not ready', () => {
    const r = room({ 2: { kind: 'open' }, 3: { connected: false } });
    expect(lobbyInfo(r, 0)).toMatchObject({ isHost: true, canStart: false, needs: '1 seat open: add a bot or wait for a player; Cy is not connected; waiting for you and Bea to be ready.' });
    expect(lobbyInfo(r, 1).needs).toMatch(/waiting for Ann and you to be ready/);
  });
  it('only the host can start, once everyone is ready; alone with bots at any time', () => {
    const all = room({ 0: { ready: true }, 1: { ready: true }, 3: { ready: true } });
    expect(lobbyInfo(all, 0)).toMatchObject({ canStart: true, needs: 'Everyone is ready. Start when you like.' });
    expect(lobbyInfo(all, 1)).toMatchObject({ canStart: false, needs: 'Everyone is ready. Waiting for the host to start.' });
    expect(lobbyInfo(room({ 1: { kind: 'bot' }, 3: { kind: 'bot' } }), 0).canStart).toBe(true);
  });
  it('with teams, both need somebody', () => {
    const ready = { ready: true, team: 0 as const };
    const r = room({ 0: ready, 1: ready, 2: { team: 0 }, 3: ready });
    expect(lobbyInfo(r, 0).canStart).toBe(true);
    const teams = { ...r, settings: { ...r.settings, teams: true } };
    expect(lobbyInfo(teams, 0)).toMatchObject({ canStart: false, needs: 'Team B is empty: somebody has to change sides.' });
  });
});

describe('settings in words', () => {
  it('lists every setting once with the host\'s own words', () => {
    const st = newLobbyRoom('ABCDE', 'Ann').settings;
    expect(lobbySettingLines(st).map(l => l.name)).toEqual(['Live battle', 'Players', 'Sides', 'Map', 'Gravity', 'Pay per round', 'Building time', 'If a player drops']);
    const val = (p: Partial<typeof st>, i: number): string => lobbySettingLines({ ...st, ...p })[i]!.value;
    const planned = lobbySettingLines({ ...st, live: false });
    expect([planned[0]!.name, planned[6]!.name]).toEqual(['Planned battle', 'Planning time']);
    expect([val({}, 0), val({ live: false }, 0)]).toEqual(['Drive, aim, and fire yourself', 'Plan 20 seconds, then watch']);
    expect([val({}, 2), val({ teams: true }, 2)]).toEqual(['Everyone for themselves', 'Two teams']);
    expect(val({ planMs: 90_000 }, 6)).toBe('90 s (round 1 longer)');
    expect(val({ planMs: 0 }, 6)).toBe('No limit');
    expect(val({ awayPolicy: 'bot', awayGraceMs: 0 }, 7)).toBe('A bot takes over at once');
    expect(val({ awayPolicy: 'bot', awayGraceMs: 60_000 }, 7)).toBe('A bot takes over after 1 min');
    expect(val({ awayPolicy: 'wait' }, 7)).toBe('Wait for the player');
    expect([val({}, 4), val({}, 5)]).toEqual(['Normal', 'Normal']);
    expect(val({ gravity: 'low' }, 4)).toMatch(/^Low\. Half the pull/);
    expect([0.5, 1.5, 2, 3].map(payout => val({ payout }, 5).split(':')[0])).toEqual(['×0.5. Less money after every round', '×1.5. 1.5 times the money after every round', '×2. Twice the money after every round', '×3. Three times the money after every round']);
  });
  it('durations, steps, clocks and lists', () => {
    expect([45_000, 90_000, 180_000, 0].map(planTimeWords)).toEqual(['45 s', '90 s', '3 min', 'No limit']);
    expect(durationWords(150_000)).toBe('2 min 30 s');
    expect(graceWords(0)).toBe('At once');
    expect(stepValue(GRACE_STEPS, 70_000, 1)).toBe(90_000);
    expect(stepValue(GRACE_STEPS, 0, -1)).toBe(0);
    expect([65_000, 8_100, 0, -5].map(clockText)).toEqual(['1:05', '0:09', '0:00', '0:00']);
    expect(listNames(['A', 'B', 'C'])).toBe('A, B, and C');
    expect([['A'], ['A', 'B']].map((names) => listNames(names))).toEqual(['A', 'A and B']);
    expect([['A', 'B'], ['A', 'B', 'C']].map((names) => listNames(names, 'or'))).toEqual(['A or B', 'A, B, or C']);
  });
});

it('offers free colours and colours held by bots or open seats, not other players\'', () => {
  const c = colorChoices(room(), 0);
  expect(c).toHaveLength(8);
  expect(c.filter(x => !x.free).map(x => x.color)).toEqual(['red', 'green']);
  expect(c.filter(x => x.mine).map(x => x.color)).toEqual(['blue']);
});

describe('the host\'s "Remove player" during a match', () => {
  const playing = (p: Record<number, Partial<Seat>> = {}): Room => room(p, { phase: 'planning' });
  const offered = (r: Room, me: number | null): boolean[] => [0, 1, 2, 3].map(i => canRemovePlayer(r, me, i));
  it('is offered to the host for every other player, connected or away; never for bots or the host', () => {
    expect(offered(playing({ 3: { connected: false } }), 0)).toEqual([false, true, false, true]);
    expect(offered(playing(), 1)).toEqual([false, false, false, false]);
    expect(offered(playing(), null)).toEqual([false, false, false, false]);
  });
  it('is gone once a bot plays the away seat, and outside a running match', () => {
    expect(canRemovePlayer(playing({ 3: { connected: false, autopilot: true } }), 0, 3)).toBe(false);
    expect(canRemovePlayer(playing({ 1: { autopilot: true } }), 0, 1)).toBe(true);
    expect(canRemovePlayer(room(), 0, 1)).toBe(false);
    expect(canRemovePlayer(room({}, { phase: 'finished' }), 0, 1)).toBe(false);
  });
  it('says what happens, before and after', () => {
    expect(removePlayerQuestion('Bea')).toBe('Remove Bea? A bot will play their seat. They can rejoin later with the room code.');
    expect(kickedText(playing())).toMatch(/removed you from this match; a bot plays your seat.*ROOMA/);
    expect(kickedText(room())).toBe('The host removed you from this room. You can join again with the room code ROOMA.');
    expect(kickedText(null)).toMatch(/with the room code\.$/);
  });
});
