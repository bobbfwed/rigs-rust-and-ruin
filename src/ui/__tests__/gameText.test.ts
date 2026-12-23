// The words of the stand-in game screen follow the room.

import { describe, expect, it } from 'vitest';
import { fakeRules } from '../../session/fakeRules';
import type { Room } from '../../session/room';
import { newLobbyRoom } from '../../session/room';
import { phaseLine, phaseTitle, seatLine, stateLines } from '../gameText';

function room(patch: Partial<Room> = {}): Room {
  const r = newLobbyRoom('ROOMA', 'Ann');
  const seats = r.seats.map((s, i) => ({ ...s, kind: i < 3 ? 'human' as const : 'bot' as const, name: ['Ann', 'Bea', 'Cy', 'Easy Bot'][i]!, connected: i < 3 }));
  return { ...r, phase: 'planning', match: fakeRules.createMatch({ map: 'dunes', seats: seats.length, seed: 1 }), seats, ...patch } as Room;
}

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
});
