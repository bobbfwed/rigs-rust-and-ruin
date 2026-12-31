// The words of the stand-in game screen follow the room.

import { describe, expect, it } from 'vitest';
import { fakeRules } from '../../session/fakeRules';
import type { Room } from '../../session/room';
import { newLobbyRoom } from '../../session/room';
import { createMatch } from '../../sim/index';
import { afterMatchLine, gravityWords, phaseLine, phaseTitle, seatLine, standings, stateLines } from '../gameText';

function room(patch: Partial<Room> = {}): Room {
  const r = newLobbyRoom('ROOMA', 'Ann');
  const seats = r.seats.map((s, i) => ({ ...s, kind: i < 3 ? 'human' as const : 'bot' as const, name: ['Ann', 'Bea', 'Cy', 'Easy Bot'][i]!, connected: i < 3 }));
  return { ...r, phase: 'planning', match: fakeRules.createMatch({ map: 'dunes', seats: seats.length, seed: 1 }), seats, ...patch } as Room;
}

describe('the sign of the gravity', () => {
  const words = (gravity: 'normal' | 'low' | 'heavy' | 'fickle' | 'fading', round = 1): ReturnType<typeof gravityWords> => gravityWords({ ...createMatch({ map: 'quarry', seed: 4, seats: 2, gravity }), round });
  it('is only there if it is another one than the normal, and names the next round if that has another', () => {
    expect(words('normal')).toBeNull();
    expect(words('low')).toEqual({ now: '×0.5', next: null, pulls: 'less', label: 'Gravity: 0.5 times the normal' });
    expect(words('heavy')).toMatchObject({ now: '×1.5', next: null, pulls: 'more' });
    expect(words('fading')).toEqual({ now: '×1.3', next: '×1.2', pulls: 'more', label: 'Gravity: 1.3 times the normal. In the next round 1.2 times' });
    expect(words('fading', 4)).toMatchObject({ now: '×1', next: '×0.9', pulls: 'same' });
    expect(words('fading', 10)).toMatchObject({ now: '×0.4', next: null, pulls: 'less' });
    for (let r = 1; r < 9; r++) expect(words('fickle', r)!.next).toBe(words('fickle', r + 1)!.now);
  });
});

describe('the stand-in game screen', () => {
  it('says what the player can do, and who is waited for', () => {
    const r = room();
    expect(phaseTitle(r)).toBe('Round 1: planning');
    expect(phaseLine(r, 0, false)).toBe('Make your plan, then press Ready.');
    const ready = { ...r, seats: r.seats.map(s => (s.index === 0 ? { ...s, ready: true } : s)) };
    expect(phaseLine(ready, 0, false)).toBe('Waiting for Bea and Cy.');
    expect(seatLine(ready, ready.seats[0]!, 0)).toBe('You · Host · Ready');
    expect(seatLine(ready, ready.seats[3]!, 0)).toBe('Bot');
    expect(stateLines(r).join(' ')).toMatch(/round 1/);
  });
  it('words the battle and the end', () => {
    expect(phaseLine(room({ phase: 'battle' }), 0, true)).toBe('The battle is running.');
    expect(phaseLine(room({ phase: 'battle' }), 0, false)).toMatch(/Waiting for the other players/);
    const m = room().match!;
    expect(phaseLine(room({ phase: 'finished', match: { ...m, winner: 1 } }), 0, false)).toBe('Bea wins the match.');
    expect(phaseLine(room({ phase: 'finished', match: { ...m, winner: 0 } }), 0, false)).toBe('You win the match.');
  });
  it('orders the seats at the end: the winner, then who lasted longest, a tie by damage', () => {
    const m = room().match!;
    const rigs = m.rigs.map((r, i) => ({ ...r, alive: i === 2, outRound: [4, 5, null, 4][i]!, damageDealt: [10, 0, 0, 30][i]! }));
    const r = room({ phase: 'finished', match: { ...m, over: true, winner: 2, rigs } as Room['match'] });
    expect(standings(r).map(s => s.index)).toEqual([2, 1, 3, 0]);
    expect(standings({ ...r, match: null })).toEqual([]);
  });
  it('with teams: the winning team stands first, whoever of it was knocked out early', () => {
    const m = room().match!;
    const rigs = m.rigs.map((r, i) => ({ ...r, alive: i === 2, outRound: [2, 5, null, 6][i]! }));
    const match = { ...m, over: true, winner: 2, teams: [0, 1, 0, 1], winnerTeam: 0, rigs } as Room['match'];
    const r = room({ phase: 'finished', match });
    expect(standings(r).map(s => s.index)).toEqual([2, 0, 3, 1]);
    expect(phaseLine(r, 0, false)).toBe('Your team wins the match.');
    expect(phaseLine(r, 1, false)).toBe('Team A wins the match.');
    expect(phaseLine(room({ phase: 'finished', match: { ...match!, winner: -1, winnerTeam: -1 } }), 0, false)).toBe('The match ends in a draw.');
  });
  it('says who may start another match', () => {
    const r = room({ phase: 'finished' });
    expect(afterMatchLine(r, true)).toMatch(/everyone who is still here/);
    expect(afterMatchLine(r, false)).toBe('Waiting for Ann to go back to the lobby for another match.');
    expect(afterMatchLine(r, true, true)).toMatch(/same bots/);
  });
});
