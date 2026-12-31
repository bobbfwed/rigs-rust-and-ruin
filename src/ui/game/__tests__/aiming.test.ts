import { describe, expect, it } from 'vitest';
import { GRAVITY, PARTS, SHELLS, combatDone, finishCombat, jointKey, shellIndex, shellPath, groundOf, startCombat, stepCombat } from '../../../sim/index';
import type { MatchState, Order } from '../../../sim/index';
import { inReach, missOf, outOfReach, reachLine, targetText, threatOf, throwAt, throwOf } from '../aimInfo';
import type { Target } from '../aimInfo';
import { placeLabel } from '../labels';
import type { Box } from '../labels';
import { lostOf, repairOps } from '../rebuild';
import { ShotLog } from '../shotLog';
import { testMatch } from './helpers';

const dent: Target = { seat: 1, name: 'Dent', x: 1000, y: 500, now: true, round: 2 };

describe('how a shot misses', () => {
  it('says short, over, above or hit, from either side, for the rig it comes nearest to', () => {
    expect(missOf([0, 500, 400, 100, 880, 500], [dent])!.text).toBe('120 short of Dent');
    expect(missOf([0, 500, 600, 100, 1300, 480], [dent])!.text).toBe('300 over Dent');
    expect(missOf([2000, 500, 1500, 100, 1120, 500], [dent])!.text).toBe('120 short of Dent');
    expect(missOf([0, 500, 1010, 300], [dent])!.text).toBe('200 above Dent');
    expect(missOf([0, 500, 990, 490, 1400, 700], [dent])).toMatchObject({ hit: true, text: 'hits Dent' });
    expect(missOf([0, 500, 990, 490], [{ ...dent, now: false }])!.text).toBe('where Dent was');
    expect(missOf([0, 0, 900, 500], [{ ...dent, name: 'Oops', x: 5000 }, dent])!.name).toBe('Dent');
    expect(missOf([0, 0, 900, 500], [])).toBeNull();
    // A flat, fast shot that goes on for a long way.
    expect(missOf([0, 400, 3000, 400], [dent])!.text).toBe('passes 100 above Dent');
  });

  it('tells a shot that is too weak from one that a hill has stopped', () => {
    const fly = (v: number, up: number, wall: number): number[] => {
      const p: number[] = [];
      let x = 0, y = 500, vy = -up;
      while (x < wall && y <= 500) { p.push(x, y); vy += 6; x += v / 60; y += vy / 60; }
      p.push(x, y);
      return p;
    };
    const f = { ticks: 1, ax: 0, ay: 360 };
    expect(missOf(fly(500, 400, Infinity), [{ ...dent, x: 1500 }], f)!.blocked).toBeNull();
    const hill = missOf(fly(500, 400, 700), [dent], f)!;
    expect(hill.blocked).toBe('hill');
    // The same shot under a rock that hangs over it.
    const under = fly(500, 400, 700), roof = under.at(-1)! - 6;
    expect(missOf(under, [dent], { ...f, solid: (_, y) => y < roof })!.blocked).toBe('roof');
    expect(hill.text).toBe('300 short of Dent');
    expect(missOf(fly(500, 400, 700), [{ ...dent, x: 3000 }], f)!.blocked).toBeNull();
  });

  it('knows how far a gun can throw at all, like the real flight', () => {
    const state = testMatch(2), wind = 20, t = throwOf('cannon', wind, GRAVITY)!;
    expect(throwOf('wheel', 0, GRAVITY)).toBeNull();
    // Whatever the angle, no shell of the rules leaves the reach, and the best one touches its edge.
    let far = 0;
    const y0 = -20000; // high above the ground
    for (let a = 5; a < 180; a += 5) {
      const p = shellPath(groundOf(state), wind, GRAVITY, shellIndex('cannon'), 0, y0, a, 100).points;
      for (let i = 2; i < p.length; i += 40) { expect(inReach({ ...t, v: t.v * 1.01 }, p[i]!, p[i + 1]! - y0)).toBe(true); if (Math.abs(p[i + 1]! - y0) < 40) far = Math.max(far, p[i]!); }
    }
    expect(inReach(t, 100000, 0)).toBe(false);
    const line = reachLine(t, 0);
    expect(Math.max(...line.filter((_, i) => i % 2 === 0))).toBeGreaterThan(SHELLS[shellIndex('cannon')]!.speed);
    expect(targetText({ ...dent, x: 100, y: 0 }, { x: 0, y: 0 }, t)).toBe('Dent, 100 away, seen now');
    expect(targetText({ ...dent, now: false, x: 100, y: 0 }, { x: 0, y: 0 }, t)).toBe('Dent, 100 away, last seen, round 2');
    expect(targetText({ ...dent, x: 9000, y: 0 }, { x: 0, y: 0 }, t)).toBe('Dent, 9000 away, too far: drive closer');
    // Near by, but far above: driving closer would not help.
    expect(outOfReach(t, 300, -5000)).toBe('high');
    expect(targetText({ ...dent, x: 0, y: -5000 }, { x: 0, y: 0 }, t)).toBe('Dent, 5000 away, too high up from here: climb first');
  });

  it('finds the aim that brings the shell to a place, as near to the aim there is as possible', () => {
    const state = testMatch(2), x0 = 5000, y0 = -20000, out = 14;
    for (const [kind, wind] of [['cannon', 20], ['mortar', -15], ['howitzer', 0]] as const) for (const [dx, dy, now] of [[600, 0, 45], [-900, 150, 130], [400, -200, 70], [700, 0, 20]] as const) {
      const t = throwOf(kind, wind, GRAVITY)!, a = throwAt(t, dx, dy, out, now);
      if (!a) { expect([kind, inReach(t, dx, dy)]).toEqual([kind, false]); continue; }
      const r = (a.angle * Math.PI) / 180, p = shellPath(groundOf(state), wind, GRAVITY, shellIndex(PARTS.find(q => q.id === kind)!.shell!), x0 + Math.cos(r) * out, y0 - Math.sin(r) * out, a.angle, a.power).points;
      let near = Infinity;
      for (let i = 0; i < p.length; i += 2) near = Math.min(near, Math.hypot(p[i]! - x0 - dx, p[i + 1]! - y0 - dy));
      expect([kind, dx, dy, a, near < 45], String(near)).toEqual([kind, dx, dy, a, true]);
    }
    // A place that the angle there is can reach keeps the angle: only the power changes.
    const t = throwOf('cannon', 0, GRAVITY)!;
    expect(throwAt(t, 600, 0, out, 45)!.angle).toBe(45);
    expect(throwAt(t, 700, 0, out, 45)!.power).toBeGreaterThan(throwAt(t, 600, 0, out, 45)!.power);
    expect(throwAt(t, 90000, 0, out, 45)).toBeNull();
  });

  it('warns of the ruin before it comes, and says which way', () => {
    const r = { kind: 'storm', left: 0, right: 9000, floor: 3000, next: { left: 1000, right: 8000, floor: 3000 } };
    expect(threatOf(r, 1200, 1300, 500)).toBeNull();
    expect(threatOf(r, 360, 460, 500)).toMatchObject({ dir: 1, text: 'The storm reaches you this round: drive right, 640 to go' });
    expect(threatOf({ ...r, right: 8300 }, 8250, 8400, 500)!.text).toBe('You stand in the storm: drive left, 400 to go');
    expect(threatOf({ ...r, kind: 'crumble' }, 360, 460, 500)!.text).toMatch(/^The ground under you breaks off this round/);
    expect(threatOf({ ...r, kind: 'flood', next: { ...r.next, floor: 400 } }, 1200, 1300, 500)!.text).toBe('The water reaches you this round: get higher, 100 up');
  });
});

describe('labels over the picture', () => {
  const clear = (b: Box, t: readonly Box[]): boolean => t.every(o => b.left >= o.right || b.right <= o.left || b.top >= o.bottom || b.bottom <= o.top);
  it('take the wished side, else another, else the nearest free place, and stay in the picture', () => {
    expect(placeLabel({ x: 400, y: 200 }, 100, [], 800, 400)).toMatchObject({ bottom: 186 });
    const above: Box = { left: 300, right: 500, top: 100, bottom: 190 };
    expect(placeLabel({ x: 400, y: 200 }, 100, [above], 800, 400)!.top).toBeGreaterThan(200);
    // A thing under a panel at the edge, as in the newcomer's pictures.
    const dock: Box = { left: 0, right: 800, top: 300, bottom: 400 }, side: Box = { left: 700, right: 800, top: 0, bottom: 290 };
    for (const [x, y] of [[790, 350], [760, 120], [2000, 350], [-300, 900], [400, 390]] as const) {
      const b = placeLabel({ x, y }, 160, [dock, side], 800, 400)!;
      expect(clear(b, [dock, side])).toBe(true);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(800);
    }
    expect(placeLabel({ x: 400, y: 200 }, 100, [{ left: 0, right: 800, top: 0, bottom: 400 }], 800, 400)).toBeNull();
  });
});

describe('rebuild', () => {
  it('puts back what was lost, the inner beams first, as far as the money goes', () => {
    const had = testMatch(2).rigs[0]!;
    const bare = { ...had, beams: [], parts: [], credits: 5000 };
    const all = repairOps(had, bare, 1);
    expect(all.missing).toBe(0);
    expect(all.ops.filter(o => o.t === 'beam')).toHaveLength(had.beams.length);
    expect(all.ops.filter(o => o.t === 'part')).toHaveLength(had.parts.length);
    expect(all.rebuild).toBeGreaterThan(0);
    const some = repairOps(had, { ...bare, credits: Math.round(all.rebuild / 2) }, 1);
    expect(some.missing).toBeGreaterThan(0);
    expect(some.rebuild).toBeLessThanOrEqual(Math.round(all.rebuild / 2));
    expect(some.ops[0]!.t).toBe('beam');
    // With little money the gun comes before the armour.
    const frame = had.beams.filter(b => b.mat === 'steel' || b.mat === 'timber');
    const poor = repairOps(had, { ...had, beams: frame, parts: had.parts.filter(p => p.kind === 'wheel'), credits: 125 }, 1);
    expect(poor.ops.some(o => o.t === 'part' && o.kind === 'cannon')).toBe(true);
    expect(lostOf(had, had)).toEqual({ beams: [], parts: [] });
    expect(repairOps(null, had, 1).ops).toEqual([]);
  });
});

describe('what became of the own shots', () => {
  const near = (gap: number): MatchState => {
    const s = testMatch(2), a = s.rigs[0]!, b = s.rigs[1]!;
    b.x = a.x + gap; b.y = a.y;
    return s;
  };
  const play = (s: MatchState, orders: Order[]): ShotLog => {
    const c = startCombat(s, [{ build: [], orders }, null]);
    const log = new ShotLog(c, 0, seat => ['Ann', 'Dent'][seat]!);
    while (!combatDone(c)) { stepCombat(c); log.take(); }
    return log;
  };
  const gun = jointKey(0, -5);
  it('tells hits from misses, and by how much', () => {
    const s = near(300);
    const list: Order[] = [];
    for (let i = 0; i < 4; i++) list.push({ t: 'fire', at: 30 + i * 260, part: gun, angle: [12, 60, 45, 85][i]!, power: [100, 40, 30, 20][i]! });
    s.rigs[0]!.parts.find(p => p.at === gun)!.facing = 40;
    const r = play(s, list).reports();
    expect(r.map(q => q.at)).toEqual([30, 290, 550, 810]);
    for (const q of r) { expect(q.text).toMatch(/short of Dent|over Dent|above Dent|below Dent|hit Dent|missed Dent|own rig/); expect(q.path.length).toBeGreaterThan(3); expect(q.gun).toBe('Cannon'); }
    expect(new Set(r.map(q => q.text)).size).toBeGreaterThan(1);
  });
  it('says what a hard landing has strained, the same beams that can be mended afterwards; and nothing after a quiet battle', () => {
    const s = testMatch(2);
    s.rigs[1]!.x = s.rigs[0]!.x + 7000;
    expect(play(structuredClone(s), []).losses()).toEqual([]);
    for (const fast of [330, 400, 470]) {
      const c = startCombat(structuredClone(s), [null, null]), w = c.world, r = c.rigOf[0]!, log = new ShotLog(c, 0, () => '');
      for (let i = 0; i < 40; i++) { stepCombat(c); log.take(); }
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) { w.jy[j] = w.jy[j]! - 40; w.jvy[j] = fast; }
      w.bodyAwake[w.jBody[w.rigCore[r]!]!] = 1;
      for (let i = 0; i < 200; i++) { stepCombat(c); log.take(); }
      const said = log.losses().find(t => /strained/.test(t)) ?? '';
      while (!combatDone(c)) { stepCombat(c); log.take(); }
      const after = finishCombat(c).rigs[0]!, worn = after.beams.filter(b => b.wear > 0).length, n = Number(/strained (\d+) beam/.exec(said)?.[1] ?? 0);
      if (worn > 0) expect([fast, said, n], said).toEqual([fast, expect.stringMatching(/^(A hard landing|Hard landings) strained/), worn]);
      else expect(n).toBe(0);
    }
  });
  it('counts all that is worn and can be mended, whatever did it', () => {
    let seen = 0;
    for (const [gap, facing] of [[260, 20], [300, 15], [340, 25]] as const) {
      const s = near(gap); s.rigs[1]!.parts.find(p => p.at === gun)!.facing = 180 - facing;
      const c = startCombat(s, [null, { build: [], orders: [30, 290, 550, 810].map((at, i) => ({ t: 'fire' as const, at, part: gun, angle: 176 - i * 3, power: 90 })) }]), log = new ShotLog(c, 0, () => 'Dent');
      while (!combatDone(c)) { stepCombat(c); log.take(); }
      const said = log.losses().find(x => /strained/.test(x)) ?? '', after = finishCombat(c).rigs[0]!, worn = after.beams.filter(b => b.wear > 0).length;
      expect([gap, Number(/(\d+) beams?/.exec(said)?.[1] ?? 0)], said).toEqual([gap, worn]);
      if (/shots/i.test(said)) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('says so if nobody is in sight', () => {
    const s = testMatch(2);
    s.known = [[null, null], [null, null]];
    s.rigs[1]!.x = s.rigs[0]!.x + 7000;
    expect(play(s, [{ t: 'fire', at: 30, part: gun, angle: 45, power: 50 }]).reports()[0]!.text).toMatch(/nobody in sight/);
  });
  it('tells of a fuel tank that goes up, whose shell did it, and what it did', () => {
    const tank = (s: MatchState, seat: number): void => { const r = s.rigs[seat]!; for (const [x, y] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) r.parts.push({ at: jointKey(x, y), kind: 'tank', facing: 90, wear: 0.97 }); };
    const shots = (dir: 1 | -1): Order[] => [30, 290, 550, 810].map((at, i) => ({ t: 'fire', at, part: gun, angle: dir > 0 ? 4 + i * 3 : 176 - i * 3, power: 90 }));
    const aimed = (s: MatchState, seat: number, facing: number): void => { s.rigs[seat]!.parts.find(p => p.at === gun)!.facing = facing; };
    // Theirs.
    const a = near(260); tank(a, 1); aimed(a, 0, 20);
    expect(play(a, shots(1)).reports().map(r => r.text).join(' | ')).toMatch(/hit Dent: .*fuel tanks? exploded/);
    // The own one, by the other's shell.
    const b = near(260); tank(b, 0); aimed(b, 1, 160);
    const c = startCombat(b, [null, { build: [], orders: shots(-1) }]), log = new ShotLog(c, 0, seat => ['Ann', 'Dent'][seat]!);
    while (!combatDone(c)) { stepCombat(c); log.take(); }
    const lost = log.losses().join(' ');
    expect(lost).toMatch(/fuel tanks? exploded \(hit by Dent\)\./);
    expect(lost).toMatch(/an exploding fuel tank \(hit by Dent\)/);
  });
  it('names what the own rig was lost to', () => {
    const s = testMatch(2), me = s.rigs[0]!;
    s.round = 5;
    s.ruin = { kind: 'storm', left: me.x + 500, right: 99999, floor: 99999, next: { left: me.x + 900, right: 99999, floor: 99999 } };
    const lines = play(s, [{ t: 'brace', at: 0, len: 1200 }]).losses().join(' ');
    expect(lines).toMatch(/Core \d+% down: the storm \d+/);
    expect(play(testMatch(2), []).losses().filter(l => l.startsWith('Core'))).toEqual([]);
  });
});
