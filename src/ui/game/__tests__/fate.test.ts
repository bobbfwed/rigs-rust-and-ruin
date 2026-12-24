import { describe, expect, it } from 'vitest';
import { jointKey } from '../../../sim/index';
import type { PartId, Ruin } from '../../../sim/index';
import { aimShort, aimWords, guardsOn, missOf, sameSpot, threatOf } from '../aimInfo';
import type { Target } from '../aimInfo';
import { adviceFor, fateOf, progress, warningOf } from '../fate';
import { MotionTrack } from '../track';
import { testMatch } from './helpers';

const storm: Ruin = { kind: 'storm', left: 0, right: 9000, floor: 3000, next: { left: 1000, right: 8000, floor: 3000 } };
const at = (x: number, bottom = 500): { x0: number; x1: number; bottom: number } => ({ x0: x - 40, x1: x + 40, bottom });
const flat = (): boolean => false;

describe('what could stop a shot', () => {
  const rig = testMatch().rigs[1]!, on = (kind: 'flak' | 'dome', facing: number): Parameters<typeof guardsOn>[4] => [{ seat: 1, name: 'Dent', rig: { ...rig, x: 1000, y: 500, parts: [{ at: jointKey(0, 0), kind, facing, wear: 0 }] } }];
  // From the left, level.
  const path = Array.from({ length: 100 }, (_, i) => [i * 10, 500]).flat();
  const kinds = (gun: PartId, foes: Parameters<typeof guardsOn>[4], x = 1000): string[] => guardsOn(path, x, 500, gun, foes).map(g => g.kind);
  it('flak near the end of the path, but not for a railgun', () => {
    expect(kinds('cannon', on('flak', 0))).toEqual(['flak']);
    expect(kinds('emp', on('flak', 0))).toEqual(['flak']);
    expect(kinds('railgun', on('flak', 0))).toEqual([]);
    expect(kinds('cannon', on('flak', 0), 600)).toEqual([]);
  });
  it('a dome only if it faces the shot, and never for EMP', () => {
    expect(kinds('cannon', on('dome', 180))).toEqual(['dome']);
    expect(kinds('cannon', on('dome', 0))).toEqual([]);
    expect(kinds('emp', on('dome', 180))).toEqual([]);
  });
});

describe('how a plan ends', () => {
  it('knows the storm, broken ground, water, a drop and the way off the map', () => {
    expect(fateOf(storm, at(2000), null, flat)).toBe('safe');
    expect(fateOf(storm, at(900), null, flat)).toBe('storm');
    expect(fateOf({ ...storm, kind: 'crumble' }, at(8100), null, flat)).toBe('breaks');
    expect(fateOf({ ...storm, next: { ...storm.next, floor: 400 } }, at(2000), null, flat)).toBe('water');
    expect(fateOf(storm, at(2000), null, x => x > 2060)).toBe('drop');
    expect(fateOf(storm, at(2000), 'fell', flat)).toBe('fell');
  });

  it('warns by what the plan does, not only by where the rig stands', () => {
    const threat = threatOf(storm, 280, 360, 500)!;
    const got = (x: number): number => progress(threat, at(320), at(x));
    // Nothing planned yet: the plain warning, and what would help.
    expect(warningOf(threat, 'storm', 0, false, 'Drive right: 240 of 720.')).toMatchObject({ bad: true, dir: 1, text: threat.text, detail: 'Drive right: 240 of 720.' });
    expect(warningOf(threat, 'storm', got(560), true, '')!.text).toBe('This plan leaves you in the storm: 240 of 720 to the right');
    expect(warningOf(threat, 'storm', got(100), true, '')!.text).toBe('This plan leaves you in the storm: no nearer to safety');
    expect(warningOf(threat, 'safe', got(1300), true, 'x')).toMatchObject({ bad: false, text: 'This plan gets you out in time', detail: '' });
    // The one that killed the second newcomer: from a safe place into the storm.
    expect(warningOf(null, 'storm', 0, true, '')).toMatchObject({ bad: true, text: 'This plan ends in the storm' });
    expect(warningOf(null, 'fell', 0, true, '')!.text).toBe('This plan takes you off the map');
    expect(warningOf(null, 'drop', 0, true, '')).toBeNull();
    expect(warningOf(null, 'safe', 0, true, '')).toBeNull();
    expect(warningOf(null, null, 0, true, '')).toBeNull();
  });

  it('says whether it can get out at all, once that is known', () => {
    const t = threatOf(storm, 280, 360, 500)!;
    expect(adviceFor(storm, t, null, 'Click')).toBe('Click the ground beyond the line: the rig finds its way there.');
    expect(adviceFor(storm, t, Float32Array.of(400, 500, 1200, 480), 'Tap')).toBe('Tap the ground beyond the line: it can get there in time.');
    expect(adviceFor(storm, t, Float32Array.of(400, 500, 900, 480), 'Tap')).toMatch(/^It cannot get out in this battle/);
  });

  it('a run says whether the rig was lost', () => {
    const state = testMatch(2);
    state.rigs[0]!.x = 5; state.rigs[0]!.y = 100;
    const t = new MotionTrack();
    t.start(state, 0, { build: [], orders: [{ t: 'drive', at: 0, len: 600, dir: -1 }] }, true);
    while (!t.work(50)) { /* to its end */ }
    expect(['fell', null]).toContain(t.end()!.lost);
  });
});

describe('how sure a shot is', () => {
  const dent: Target = { seat: 1, name: 'Dent', x: 1000, y: 500, now: true, round: 2 };
  const hit = missOf([0, 500, 990, 490, 1400, 700], [dent])!, miss = missOf([0, 500, 880, 500], [dent])!;
  it('does not promise what the other one may undo', () => {
    expect(aimWords(hit, 2, 0)).toBe('hits Dent, if it stays there');
    expect(aimWords(hit, 18, 0)).toBe('would hit where Dent stands now');
    expect(aimWords(hit, 18, 112)).toBe('would hit where Dent stands now, give or take 110');
    expect(aimWords(hit, 2, 0, [{ kind: 'flak', seat: hit.seat, name: 'Dent' }])).toBe('hits Dent, if its flak misses it');
    expect(aimWords(hit, 9, 60, [{ kind: 'dome', seat: 7, name: 'Oops' }])).toBe('would hit where Dent stands now, give or take 60, unless Oops\'s dome is on');
    expect(aimWords(hit, 2, 0, [{ kind: 'dome', seat: 7, name: 'Oops' }, { kind: 'flak', seat: hit.seat, name: 'Dent' }])).toBe('hits Dent, unless its flak or Oops\'s dome stops it');
    expect(aimShort(hit, 9, 45, [{ kind: 'flak', seat: hit.seat, name: 'Dent' }])).toBe('would hit if it stays ±45, flak');
    expect(aimWords(miss, 2, 10)).toBe('120 short of Dent');
    expect(aimWords(miss, 9, 60)).toBe('120 short of Dent, give or take 60');
    expect(aimWords(missOf([0, 500, 990, 490], [{ ...dent, now: false }])!, 2, 0)).toBe('would hit where Dent was');
  });
  it('finds the power for the same spot from another place on the rig', () => {
    // On flat ground a shot comes down at a distance of p squared.
    const from = (x: number) => (p: number): number => x + p * p * 0.2;
    expect(sameSpot(from(0), 70, 980, 0)).toBe(70);
    const p = sameSpot(from(80), 70, 980, 80);
    expect(Math.abs(from(80)(p) - 980)).toBeLessThan(16);
    expect(Math.abs(p - 67)).toBeLessThanOrEqual(1);
    const back = (q: number): number => 2000 - q * q * 0.2;
    expect(Math.abs(back(sameSpot(back, 40, 1000, 2000)) - 1000)).toBeLessThan(16);
    expect(sameSpot(() => null, 55, 0, 0)).toBe(55);
  });
});
