import { describe, expect, it } from 'vitest';
import { BY_CRASH, BY_TANK, EV, EV_STRIDE, launch } from '../../sim/physics';
import { SHELLS, allied, createMatch, hashState, shellIndex, startCombat, stepCombat } from '../../sim/index';
import type { Combat, MatchSetup } from '../../sim/index';
import { BattleTally } from '../count';
import { playMatch } from './battles';

/** The same things counted in another way: shots by the guns that begin to load, and everything else by what is left of the rigs. */
class Other {
  shots: number[] = [];
  kills: number[] = [];
  lost = 0;
  private ready: Map<number, number>[] = [];
  private surged: boolean[] = [];
  constructor(private readonly c: Combat) { c.runs.forEach((_, i) => { this.ready[i] = new Map(); this.surged[i] = false; this.shots[c.runs[i]!.seat] = 0; this.kills[c.runs[i]!.seat] = 0; }); }
  tick(): void {
    this.c.runs.forEach((run, i) => {
      for (const [part, at] of run.readyAt) if (this.ready[i]!.get(part) !== at) { this.ready[i]!.set(part, at); this.shots[run.seat]!++; }
      if (run.surged && !this.surged[i]) { this.surged[i] = true; this.shots[run.seat]!++; }
    });
  }
  end(): void {
    const { c } = this, w = c.world;
    for (const run of c.runs) {
      const r = c.rigOf[run.seat]!, by = w.rigLostBy[r]!;
      if (w.rigAlive[r] !== 0) continue;
      this.lost++;
      if (by >= 0 && !allied(c.before, w.rigSeat[by]!, run.seat)) this.kills[w.rigSeat[by]!]!++;
    }
  }
}

const SETUPS: [string, MatchSetup, number][] = [
  ['live', { map: 'terraces', seed: 11, seats: 4, live: true }, 2],
  ['live teams', { map: 'quarry', seed: 5, seats: 4, live: true, teams: [0, 1, 0, 1] }, 2],
  ['planned', { map: 'terraces', seed: 3, seats: 4 }, 4],
  ['planned, eight', { map: 'longgorge', seed: 8, seats: 8, startCredits: 2500 }, 2],
];

describe('counting a battle', () => {
  it.each(SETUPS)('agrees with other ways of counting, and changes nothing: %s', (_name, setup, rounds) => {
    let tally!: BattleTally, other!: Other, shots = 0, hits = 0, beams = 0, snaps = 0;
    const counted = playMatch(setup, rounds, {
      begin: c => { tally = new BattleTally(c); other = new Other(c); },
      tick: c => {
        tally.take(); other.tick();
        const w = c.world;
        for (let n = 0; n < w.nev; n++) if (w.events[n * EV_STRIDE] === EV.SNAP && [1, 2, 3].includes(w.events[n * EV_STRIDE + 5]!)) snaps++;
      },
      end: (c, after) => {
        other.end();
        let cores = 0, lost = 0;
        for (const run of c.runs) {
          const n = tally.of(run.seat)!, r = c.rigOf[run.seat]!;
          expect(n.shots).toBe(other.shots[run.seat]);
          expect(n.hits).toBeLessThanOrEqual(n.shots);
          expect(n.cores).toBe(other.kills[run.seat]);
          // The rules pay for harm, without saying by which shot: with no hit there is none, but for driving into somebody and for tanks.
          if (n.hits === 0) expect(n.bestShot).toBe(0);
          if (n.hits === 0 && c.world.dealtBy[BY_CRASH] === 0 && c.world.dealtBy[BY_TANK] === 0) expect(c.world.rigDealt[r]).toBe(0);
          if (c.world.rigDealt[r] === 0 && n.harm > 0) throw new Error('harm that the rules know nothing of');
          expect(n.secs).toBeLessThanOrEqual(Math.ceil(c.tick / 60));
          expect(n.air).toBeLessThanOrEqual(n.secs);
          expect(Object.values(n).every(v => Number.isInteger(v) && v >= 0)).toBe(true);
          shots += n.shots; hits += n.hits; beams += n.beams; cores += n.cores; lost += n.lost;
          if (!after.rigs[run.seat]!.alive && c.lostAt[run.seat]! >= 0) expect(n.lost).toBe(1);
        }
        expect(lost).toBe(other.lost);
        expect(cores).toBeLessThanOrEqual(lost);
      },
    });
    expect(shots).toBeGreaterThan(5);
    expect(hits).toBeGreaterThan(0);
    expect(beams).toBeGreaterThan(0);
    expect(beams).toBeLessThanOrEqual(snaps);
    expect(hashState(counted)).toBe(hashState(playMatch(setup, rounds)));
  }, 120_000);

  /** A battle with one shell of `owner` just above the rig of `at`, flying down. */
  const drop = (owner: number, at: number, shell: string, teams?: number[], beside = 0): { c: Combat; t: BattleTally } => {
    const c = startCombat(createMatch({ map: 'terraces', seed: 4, seats: 3, live: true, ...(teams ? { teams } : {}) }), [null, null, null]), t = new BattleTally(c);
    for (let i = 0; i < 30; i++) { stepCombat(c); t.take(); }
    const w = c.world, r = c.rigOf[at]!, j = w.rigCore[r]!, k = shellIndex(shell);
    const i = launch(w, k, w.jx[j]! + beside, w.rigY0[r]! - 60, 0, SHELLS[k]!.speed || 600, c.rigOf[owner]!, 0);
    w.shState[i] = 1;
    for (let n = 0; n < 90 && !c.done; n++) { stepCombat(c); t.take(); }
    return { c, t };
  };

  it('a shell that wears the rig of another is a hit, whatever it is', () => {
    for (const s of ['cannon', 'pellet', 'rail', 'mortar', 'howitzer', 'drill', 'bomblet', 'surge']) {
      const { t } = drop(0, 1, s);
      expect([s, t.of(0)!.shots, t.of(0)!.hits]).toEqual([s, 1, 1]);
      expect(t.of(0)!.bestShot).toBeGreaterThan(0);
      expect(t.of(1)).toMatchObject({ shots: 0, hits: 0 });
    }
  });
  it('a team-mate, the own rig and the ground are no hits', () => {
    expect(drop(0, 1, 'howitzer', [0, 0, 1]).t.of(0)).toMatchObject({ shots: 1, hits: 0, harm: 0, beams: 0, cores: 0 });
    expect(drop(0, 0, 'howitzer').t.of(0)).toMatchObject({ shots: 1, hits: 0, harm: 0, beams: 0 });
    expect(drop(0, 1, 'cannon', undefined, 400).t.of(0)).toMatchObject({ shots: 1, hits: 0 });
  });
  it('a pulse is a hit when it switches something off', () => {
    const { c, t } = drop(0, 1, 'emp');
    const r = c.rigOf[1]!, off = [...c.offUntil].some((n, j) => n > 0 && j >= c.world.rigJ0[r]! && j < c.world.rigJ1[r]!);
    expect(t.of(0)!.hits).toBe(off ? 1 : 0);
  });
  it('does not count once more what is long over', () => {
    const { c, t } = drop(0, 1, 'cannon'), was = t.of(0);
    for (let n = 0; n < 60; n++) { stepCombat(c); t.take(); }
    expect(t.of(0)).toMatchObject({ shots: was!.shots, hits: was!.hits, harm: was!.harm });
  });
});
