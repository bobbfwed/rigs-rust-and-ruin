// The computer player of a live round: it plays by the rules, uses only what it sees, and gets something done.
import { describe, expect, it } from 'vitest';
import { GAME_MAPS, ROCK, applyBuild, combatTicks, isWheel, createMatch, finishCombat, giveLive, hashState, readLive, seesNow, startCombat, stepCombat } from '../../sim/index';
import type { Combat, LiveAct, MatchState, Rig } from '../../sim/index';
import { startingRig } from '../../sim/build';
import { rigTilt } from '../../sim/physics';
import { shapeOf } from '../../sim/place';
import { layDown } from '../../sim/presets';
import { buildTerrain } from '../../sim/terrain';
import type { MapPiece, Terrain } from '../../sim/terrain';
import { isGun } from '../builder';
import { LiveBot } from '../live';
import { botPlan } from '../plan';
import type { BotLevel } from '../plan';
import { outlineOf, reachFrom } from '../../route/ways';

/** Plays a round with a bot of a level in every seat. */
function round(s: MatchState, level: BotLevel, each?: (c: Combat, seat: number, acts: LiveAct[]) => void): { c: Combat; after: MatchState } {
  const c = startCombat(s, s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, level) : null)));
  const bots = s.rigs.map((r) => new LiveBot(r.seat, level));
  while (!c.done) {
    for (const b of bots) {
      const acts = b.think(c);
      each?.(c, b.seat, acts);
      for (const act of acts) giveLive(c, { tick: c.tick, seat: b.seat, act });
    }
    stepCombat(c);
  }
  return { c, after: finishCombat(c) };
}

describe('a live bot', () => {
  it('sends only proper acts, not too many, moves, shoots at whom it sees, and does the same again', () => {
    let fired = 0;
    let blind = 0;
    let moved = 0;
    for (const map of GAME_MAPS.slice(0, 2)) {
      const s = createMatch({ map: map.id, seed: 4, seats: 4, live: true });
      let acts = 0;
      const { c, after } = round(s, 'medium', (b, seat, list) => {
        acts += list.length;
        for (const a of list) {
          expect(readLive(a)).toEqual(a);
          if (a.t !== 'fire') continue;
          fired++;
          if (!s.rigs.some((r) => r.seat !== seat && b.lostAt[r.seat]! < 0 && seesNow(b, seat, r.seat))) blind++;
        }
      });
      expect(acts / 4 / (combatTicks(s) / 60)).toBeLessThan(3);
      moved += c.runs.filter((r) => r.furthest > 300).length;
      expect(hashState(round(JSON.parse(JSON.stringify(s)) as MatchState, 'medium').after)).toBe(hashState(after));
    }
    expect(moved).toBeGreaterThan(4);
    expect(fired).toBeGreaterThan(10);
    // Now and then it fires into the dark, to be found.
    expect(blind).toBeLessThan(fired / 2);
  }, 60000);

  it('only builds in its plan', () => {
    const s = createMatch({ map: 'quarry', seed: 4, seats: 2, live: true });
    const plan = botPlan(s, 0, 'hard');
    expect(plan.orders).toEqual([]);
    expect(plan.build.length).toBeGreaterThan(0);
  });

  it('sits still in a planned round', () => {
    const s = createMatch({ map: 'quarry', seed: 4, seats: 2 });
    const c = startCombat(s, [null, null]);
    expect(new LiveBot(0, 'hard').think(c)).toEqual([]);
  });

  it('does not shoot at its team, nor through it', () => {
    const s = createMatch({ map: 'terraces', seed: 6, seats: 4, live: true, teams: [0, 0, 1, 1] });
    let hits = 0;
    const { c } = round(s, 'hard', (b, seat) => {
      if (seat !== 0) return; // once per tick
      const w = b.world;
      for (let e = 0; e < w.nev; e++) if (w.events[e * 8] === 6 && w.events[e * 8 + 6]! >= 0 && w.events[e * 8 + 6] !== w.events[e * 8 + 3] && w.rigTeam[w.events[e * 8 + 6]!] === w.rigTeam[w.events[e * 8 + 3]!]) hits++;
    });
    expect(c.done).toBe(true);
    expect(hits).toBeLessThan(3);
  }, 60000);
});

/** A map of one piece of rock with this outline from above, 3000 wide. */
const ground = (top: number[], more: MapPiece[] = []): Terrain => buildTerrain({ id: 'x', name: '', w: 3000, h: 1200, ruin: 'none', starts: [], pieces: [{ mat: ROCK, top, bottom: [0, 1200, 3000, 1200], rough: 0, skin: 0 }, ...more] }, 1, []);

describe('the way of a rig', () => {
  it('goes round a place where a corner of it would touch a roof, and says that it does not fit there', () => {
    // Lower than the rig is high, over a stretch of 100.
    const roof: MapPiece = { mat: ROCK, top: [1000, 560, 1100, 560], bottom: [1000, 620, 1100, 620], rough: 0, skin: 0 };
    const t = ground([0, 700, 3000, 700], [roof]);
    // (Its free height alone would do, as measured in the middle.)
    const legs = { tall: 60, half: 45, hop: (): boolean => false, drop: 200 };
    const free = reachFrom(t, 500, 690, legs);
    const whole = reachFrom(t, 500, 690, { ...legs, outline: outlineOf(shapeOf(startingRig(0, 40))) });
    const f = whole.floors;
    const node = (x: number): number => { let best = -1; for (let i = 0; i < f.x.length; i++) if (Math.abs(f.x[i]! - x) <= 10 && f.y[i]! > 650) best = i; return best; };
    for (const x of [1010, 1050, 1090]) expect(whole.fits[node(x)], `x ${x}`).toBe(2);
    for (const x of [700, 900, 1200, 1500]) expect(whole.fits[node(x)], `x ${x}`).toBe(1);
    expect(whole.cost[node(1500)]!).toBeGreaterThan(free.cost[node(1500)]! + 500);
    // What was held somewhere once finds that place dearer.
    const toll = new Map([[node(1300), 5000]]);
    expect(reachFrom(t, 500, 690, { ...legs, toll }).cost[node(1300)]!).toBeGreaterThan(5000);
  });
});

describe('what bots get about on', () => {
  /** The rigs of a match of bots at the start of every battle. */
  const rigs = (seed: number, live: boolean, level: BotLevel): Rig[] => {
    let s = createMatch({ map: 'terraces', seed, seats: 7, ...(live ? { live: true } : {}) });
    const out: Rig[] = [];
    // (Nobody fights here: money comes in, and what they buy is what counts.)
    for (let k = 0; k < 7; k++) {
      const plans = s.rigs.map((r) => botPlan(s, r.seat, level));
      s = { ...s, round: s.round + 1, rigs: s.rigs.map((r, i) => { const built = applyBuild(s, i, plans[i]!.build); expect(built.ok).toBe(true); return built.ok ? { ...built.value, credits: built.value.credits + 500 } : r; }) };
      out.push(...s.rigs);
    }
    return out.slice(-7);
  };
  it('goes by their character, is all of one kind on a rig, and differs from rig to rig', () => {
    const l = [...rigs(3, true, 'medium'), ...rigs(8, true, 'hard')];
    const kinds = l.map((r) => [...new Set(r.parts.filter((p) => isWheel(p.kind)).map((p) => p.kind))]);
    for (const k of kinds) expect(k.length).toBeLessThanOrEqual(1);
    expect(new Set(kinds.flat()).size).toBeGreaterThanOrEqual(3);
    expect(new Set(l.map((r) => r.gear ?? 'gyro')).size).toBe(3);
    expect(l.some((r) => (r.engine ?? 0) > 0)).toBe(true);
    expect(l.some((r) => (r.tread ?? 0) > 0)).toBe(true);
    for (const r of l) expect(r.parts.some((p) => isGun(p.kind))).toBe(true);
  }, 60000);
  it('in planned rounds is held level by the gyro, which its plans count on', () => {
    for (const r of rigs(5, false, 'medium')) expect(r.gear).toBeUndefined();
  }, 60000);
});

describe('a live bot in trouble', () => {
  it('that lies on its side gets up by whatever device it has', () => {
    for (const gear of [undefined, 'jets', 'legs'] as const) {
      const s = createMatch({ map: 'proving', seed: 4, seats: 2, live: true });
      if (gear) s.rigs[0]!.gear = gear;
      const c = startCombat(s, [null, null]);
      const bot = new LiveBot(0, 'medium');
      const w = c.world;
      for (let i = 0; i < 20; i++) stepCombat(c);
      layDown(w, c.rigOf[0]!, 90);
      let up = -1;
      const used = new Set<string>();
      for (let i = 0; i < 500 && up < 0; i++) {
        for (const act of bot.think(c)) { used.add(act.t); giveLive(c, { tick: c.tick, seat: 0, act }); }
        stepCombat(c);
        if (Math.abs(rigTilt(w, c.rigOf[0]!)) < 20) up = i;
      }
      expect(up, gear ?? 'gyro').toBeGreaterThan(0);
      expect(used.has('level'), gear ?? 'gyro').toBe(true);
      if (gear) expect(used.has('lean')).toBe(false);
    }
  });
});
