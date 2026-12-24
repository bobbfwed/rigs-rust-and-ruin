// The playhead: any moment of the plan at once, exactly as the run had it, and nothing used up by looking.
import { describe, expect, it } from 'vitest';
import { combatDone, createMatch, jointKey, startRehearsal, stepCombat } from '../../../sim/index';
import type { MatchState, Plan } from '../../../sim/index';
import { Film, FilmStage, filmWords } from '../film';
import { Playhead } from '../playhead';

const state = (): MatchState => createMatch({ map: 'terraces', seed: 5, seats: 2 });
const gunOf = (s: MatchState): number => s.rigs[0]!.parts.find(p => p.kind === 'cannon')!.at;
/** Drives, and shoots into the ground beside itself. */
const planOf = (s: MatchState): Plan => ({ build: [], orders: [
  { t: 'drive', at: 30, len: 300, dir: 1 },
  { t: 'fire', at: 60, part: gunOf(s), angle: 40, power: 30 }, { t: 'fire', at: 400, part: gunOf(s), angle: 40, power: 60 },
] });

function run(s: MatchState, plan: Plan): { film: Film; at: Map<number, { x: number[]; mat: Uint8Array; shells: number }> } {
  const c = startRehearsal(s, 0, plan), film = new Film(c, 0), at = new Map<number, { x: number[]; mat: Uint8Array; shells: number }>();
  while (!combatDone(c)) {
    stepCombat(c);
    film.take();
    if (film.ticks % 25 === 0) at.set(film.ticks, { x: [...c.world.jx.slice(0, c.world.rigJ1[0]!), ...c.world.jy.slice(0, c.world.rigJ1[0]!)], mat: c.world.terrain!.mat.slice(), shells: c.world.shLive.slice(0, c.world.ns).reduce((n, v) => n + v, 0) });
  }
  return { film, at };
}

describe('the film of a plan', () => {
  it('shows every moment as it was, forwards, backwards and in jumps: rig, shells and holes', () => {
    const s = state(), { film, at } = run(s, planOf(s)), stage = new FilmStage(s, film, [s.rigs[1]!]), w = stage.world;
    const ticks = [...at.keys()], order = [...ticks, ...[...ticks].reverse(), ticks[5]!, ticks[1]!, ticks.at(-1)!, ticks[0]!];
    expect(film.holes(film.ticks).length).toBeGreaterThan(0);
    for (const t of order) {
      stage.show(film, t, false);
      const real = at.get(t)!, n = w.rigJ1[0]!;
      expect(Math.max(...[...w.jx.slice(0, n), ...w.jy.slice(0, n)].map((v, i) => Math.abs(v - real.x[i]!))), String(t)).toBeLessThan(0.01);
      expect(w.shLive.slice(0, w.ns).reduce((m, v) => m + v, 0), String(t)).toBe(real.shells);
      expect(Buffer.compare(Buffer.from(w.terrain!.mat), Buffer.from(real.mat)), `ground at ${t}`).toBe(0);
      // The other one stands where it stands.
      expect(w.jx[w.rigCore[1]!]).toBeCloseTo(s.rigs[1]!.x, 0);
    }
  });

  it('shows the device that sets the rig level at work, at any moment and at rest again', () => {
    for (const gear of ['jets', 'legs'] as const) {
      const s = state();
      s.rigs[0]!.credits = 1000;
      const plan: Plan = { build: [{ t: 'gear', to: gear }], orders: [{ t: 'drive', at: 0, len: 200, dir: 1 }, { t: 'level', at: 200 }] };
      const c = startRehearsal(s, 0, plan), film = new Film(c, 0), t: number[] = [0], dir: number[] = [0];
      while (!combatDone(c)) { stepCombat(c); film.take(); t.push(c.world.rigLevelT[0]!); dir.push(c.world.rigLevelDir[0]!); }
      const busy = t.findIndex(v => v > 0.3), stage = new FilmStage(s, film, []), w = stage.world;
      expect([gear, busy > 200]).toEqual([gear, true]);
      for (const at of [busy, 10, busy + 2, film.ticks, busy]) {
        stage.show(film, at, false);
        expect([gear, at, w.rigLevelT[0]!, w.rigLevelDir[0]!]).toEqual([gear, at, expect.closeTo(t[at]!, 5), dir[at]!]);
      }
    }
  });

  it('shows a flight with its fire: thrusters, side jets, how full the tanks are, also backwards and at rest', () => {
    const s = state(), rig = s.rigs[0]!;
    for (const [x, y, kind] of [[-2, -2, 'thruster'], [2, -2, 'thruster'], [-2, 2, 'thruster'], [2, 2, 'thruster'], [0, -2, 'tank']] as const) rig.parts.push({ at: jointKey(x, y), kind, facing: 90, wear: 0 });
    rig.gear = 'jets';
    const c = startRehearsal(s, 0, { build: [], orders: [{ t: 'burn', at: 10, len: 120 }, { t: 'tilt', at: 40, len: 60, to: 25 }] }), film = new Film(c, 0), w0 = c.world;
    const now = (w: typeof w0): number[] => [w.rigBurn[0]!, w.rigDry[0]!, w.rigWork[0]!, w.rigFull[0]!, ...film.jets.map(j => w.jThrust[j]!)], real = [now(w0)];
    while (!combatDone(c) && c.tick < 300) { stepCombat(c); film.take(); real.push(now(w0)); }
    expect(film.jets).toHaveLength(4);
    expect(real.filter(r => r[0] === 1).length).toBeGreaterThan(80);
    expect(real.some(r => r[2] === 1)).toBe(true);
    expect(real.at(-1)![3]).toBeLessThan(1);
    const stage = new FilmStage(s, film, []);
    for (const t of [60, 61, 5, 130, 45, film.ticks, 80]) { stage.show(film, t, false); now(stage.world).forEach((v, i) => expect(v, `${t}: ${i}`).toBeCloseTo(real[t]![i]!, 1)); }
  });

  it('passes on what happens in a tick only while it plays', () => {
    const s = state(), { film } = run(s, planOf(s)), stage = new FilmStage(s, film, []);
    let events = 0;
    for (let t = 1; t <= film.ticks; t++) { stage.show(film, t, true); events += stage.world.nev; }
    expect(events).toBeGreaterThan(0);
    stage.show(film, 100, false);
    expect(stage.world.nev).toBe(0);
  });

  it('keeps little: a few hundred kilobytes for a small rig', () => {
    const s = state(), { film } = run(s, planOf(s));
    expect(film.size).toBeLessThan(1_500_000);
  });

  it('says in one line what goes wrong', () => {
    expect(filmWords([])).toBeNull();
    expect(filmWords([{ at: 120, kind: 'breaks', n: 2 }, { at: 300, kind: 'breaks', n: 1 }])).toEqual({ text: '3 beams break, the first at 2.0 s', bad: true, at: 120 });
    expect(filmWords([{ at: 120, kind: 'breaks', n: 1 }, { at: 600, kind: 'lost', n: 0 }])!.text).toBe('Your Core would not survive this plan: lost at 10.0 s');
  });
});

describe('the playhead', () => {
  it('runs at its speed, waits for the run, and stops at its end', () => {
    const h = new Playhead();
    expect([h.at, h.shown]).toEqual([0, false]);
    h.play();
    let n = 0;
    for (let i = 0; i < 60; i++) n += h.advance(1 / 60, 1200, false);
    expect(Math.abs(n - 60)).toBeLessThan(2);
    h.speed = 4;
    for (let i = 0; i < 15; i++) h.advance(1 / 60, 1200, false);
    expect(Math.abs(h.at - 120)).toBeLessThan(5);
    // The run has not come further yet: it waits there, and goes on.
    for (let i = 0; i < 60; i++) h.advance(1 / 60, 200, false);
    expect([h.at, h.playing]).toEqual([200, true]);
    for (let i = 0; i < 300; i++) h.advance(1 / 60, 900, true);
    expect([h.at, h.playing]).toEqual([900, false]);
    // From the end it starts again.
    h.play(900);
    expect(h.at).toBe(0);
    h.put(333.4);
    expect([h.at, h.playing]).toEqual([333, false]);
  });
});
