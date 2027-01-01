// At the end of a match: up to three things worth a remark. Only what the count shows, only when one player alone stands out, and different players
// as far as it goes. No DOM.

import type { SeatCount } from './count';

export interface Award { title: string; seat: number; /** The number behind it. */ note: string }

interface Row { title: string; /** What is compared, the most wins; null: not in question. */ of(s: SeatCount, all: readonly SeatCount[]): number | null; note(s: SeatCount): string }

const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const least = (n: number, min: number): number | null => (n >= min ? n : null);

/** In this order: the first three that have a winner are shown. */
const ROWS: readonly Row[] = [
  { title: 'Most ammunition wasted', of: s => (s.hits * 2 < s.shots ? least(s.shots - s.hits, 5) : null), note: s => `${s.shots - s.hits} of ${many(s.shots, 'shot')} hit no opponent` },
  { title: 'Aimed before firing', of: s => (s.shots >= 5 && s.hits >= 3 && s.hits * 2 >= s.shots ? s.hits / s.shots : null), note: s => `${s.hits} of ${many(s.shots, 'shot')} hit` },
  { title: 'Saved all the ammunition', of: (s, all) => (s.shots === 0 && s.secs >= 20 && all.filter(o => o.shots > 0).length === all.length - 1 ? 1 : null), note: () => 'no shots at all' },
  { title: 'Longest reach', of: s => least(s.bestShot, 30), note: s => `a hit from ${s.bestShot} m` },
  { title: 'Most beams broken', of: s => least(s.beams, 5), note: s => `${many(s.beams, 'beam')} of other people` },
  { title: 'Least fond of the ground', of: s => least(s.air, 10), note: s => `${s.air} s in the air` },
  { title: 'Most restless', of: s => least(s.metres, 50), note: s => `${s.metres} m travelled` },
];

export const AWARDS_MOST = 3;

export function awards(seats: readonly (SeatCount | null)[]): Award[] {
  const there = seats.flatMap((s, seat) => (s ? [{ s, seat }] : [])), all = there.map(t => t.s), out: Award[] = [], spare: Award[] = [];
  if (there.length < 2) return [];
  for (const row of ROWS) {
    let best = -Infinity, who: { s: SeatCount; seat: number } | null = null;
    for (const t of there) {
      const v = row.of(t.s, all);
      if (v === null || v < best) continue;
      who = v === best ? null : t;
      best = v;
    }
    if (!who) continue;
    const award = { title: row.title, seat: who.seat, note: row.note(who.s) };
    (out.some(a => a.seat === who.seat) ? spare : out).push(award);
  }
  return [...out, ...spare].slice(0, AWARDS_MOST);
}
