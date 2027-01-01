import { describe, expect, it } from 'vitest';
import { dayText, share, statGroups, statLine, timeText, wayText, withShare } from '../statsText';

describe('the words of the statistics', () => {
  it('numbers', () => {
    expect([share(1, 3), share(0, 0), withShare(1, 2), withShare(0, 0)]).toEqual(['33%', '', '1 (50%)', '0']);
    expect([wayText(999), wayText(3449)]).toEqual(['999 m', '3.4 km']);
    expect([timeText(59), timeText(60), timeText(3600), timeText(3720)]).toEqual(['59 s', '1 min', '1 h', '1 h 2 min']);
    expect(dayText(20_000)).toBe('4 October 2024');
  });
  it('kinds and groups that never happened are left out', () => {
    const g = statGroups({ played: 2, won: 1, solo: 2, soloWon: 1, shots: 4, hits: 1 });
    expect(g.map(x => x.title)).toEqual(['Matches', 'Shooting']);
    expect(g[0]!.rows).toEqual([['Played', '2'], ['Won', '1 (50%)'], ['Against bots only', '2, won 1']]);
  });
  it('solo missions: played, completed, and the cogs of the campaign, also those from before the counting', () => {
    expect(statGroups({ played: 1, tries: 4, missionWon: 3 }, { have: 7, most: 120 }).at(-1)).toEqual({ title: 'Solo missions', rows: [['Played', '4'], ['Completed', '3 (75%)'], ['Cogs collected', '7 of 120']] });
    expect(statGroups({ played: 1 }, { have: 7, most: 120 }).at(-1)!.rows).toEqual([['Played', '0'], ['Completed', '0'], ['Cogs collected', '7 of 120']]);
    expect(statGroups({ played: 1 }, { have: 0, most: 120 }).map(x => x.title)).not.toContain('Solo missions');
  });
  it('one line for the profile', () => {
    expect(statLine({ played: 1, won: 0, shots: 10, hits: 4, cores: 1 })).toBe('1 match played, 0 won. 40% of 10 shots hit. 1 Core destroyed.');
  });
});
