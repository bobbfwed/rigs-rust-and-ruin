import { describe, expect, it } from 'vitest';
import type { Room, Seat, Team } from '../../session/room';
import { teamGroups } from '../seatParts';

const room = (...seats: [Seat['kind'], Team][]): Pick<Room, 'seats'> => ({ seats: seats.map(([kind, team], index) => ({ index, kind, team }) as Seat) });

describe('the two teams in the lobby', () => {
  it('have their seats in the order of the seats, and say who is there', () => {
    const [a, b] = teamGroups(room(['human', 0], ['bot', 1], ['human', 0], ['open', 1], ['bot', 1], ['bot', 0]));
    expect(a).toMatchObject({ team: 0, who: '2 people, 1 bot' });
    expect(b).toMatchObject({ team: 1, who: '2 bots, 1 open seat' });
    expect([a!.seats.map(s => s.index), b!.seats.map(s => s.index)]).toEqual([[0, 2, 5], [1, 3, 4]]);
  });
  it('say so when nobody is in one', () => {
    const [a, b] = teamGroups(room(['human', 1], ['open', 1]));
    expect(a).toEqual({ team: 0, seats: [], who: 'Nobody yet' });
    expect(b!.who).toBe('1 person, 1 open seat');
  });
});
