// Computer players that fly: who does, what they build, and how they get about in the air.
import { describe, expect, it } from 'vitest';
import { GRID, applyBuild, createMatch, flies, flightOf, giveLive, jointKey as k, jointX, jointY, shellIndex, startCombat, stepCombat } from '../../sim/index';
import type { Combat, MatchState, PartId, Rig } from '../../sim/index';
import { hash3, makeRng } from '../../sim/fixed';
import { grounded, launch, rigTilt } from '../../sim/physics';
import { shapeOf } from '../../sim/place';
import { CHARACTERS, drawing, isFlier } from '../drawings';
import { Wings } from '../flight';
import { LiveBot } from '../live';
import { botPlan } from '../plan';
import type { BotLevel } from '../plan';

const count = (rig: Rig, ...kinds: PartId[]): number => rig.parts.filter((p) => kinds.includes(p.kind)).length;
const mirrored = (rig: Rig, kind: PartId): boolean => rig.parts.every((p) => p.kind !== kind || rig.parts.some((q) => q.kind === kind && jointX(q.at) === -jointX(p.at) && jointY(q.at) === jointY(p.at)));

/** A live match in which everybody has built for some rounds without a fight; one of the five seats is a flier's. */
function grown(map: string, seed: number, rounds: number, level: BotLevel, each?: (s: MatchState) => void): { s: MatchState; seat: number } {
  let s = createMatch({ map, seed, seats: 5, live: true });
  const seat = s.rigs.findIndex((r) => isFlier(s, r.seat));
  for (let r = 1; r <= rounds; r++) {
    const now = { ...s, round: r };
    s = { ...now, rigs: s.rigs.map((rig, i) => { const b = applyBuild(now, i, botPlan(now, i, level).build); expect(b.ok).toBe(true); return b.ok ? b.value : rig; }) };
    each?.(s);
    if (r < rounds) s = { ...s, rigs: s.rigs.map((rig) => ({ ...rig, credits: rig.credits + 420 })) };
  }
  return { s, seat };
}

/** One bot plays; everybody else only stands there. */
function play(c: Combat, bot: LiveBot, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks && !c.done; i++) {
    for (const act of bot.think(c)) giveLive(c, { tick: c.tick, seat: bot.seat, act });
    stepCombat(c);
    each?.();
  }
}
const start = (s: MatchState): Combat => startCombat(s, s.rigs.map(() => null));
const broken = (c: Combat, seat: number): number => { const w = c.world, r = c.rigOf[seat]!; let n = 0; for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) n += w.bBroken[b]!; return n; };

describe('who flies', () => {
  it('is one computer player in five, and none in planned rounds', () => {
    let n = 0;
    for (let seed = 1; seed <= 100; seed++) for (let seat = 0; seat < 5; seat++) {
      const s = { seed };
      if (isFlier({ ...s, live: true }, seat)) n++;
      expect(isFlier(s, seat)).toBe(false);
    }
    expect(n).toBe(100);
  });

  it('and nobody else draws thrusters or tanks: too few of them would only take the hop away', () => {
    for (const who of CHARACTERS) for (let i = 0; i < 4; i++) for (const f of drawing(who, makeRng(hash3(i, 7, 7))).bays.flatMap((b) => b.fittings)) expect('kind' in f && (f.kind === 'thruster' || f.kind === 'tank'), who).toBe(false);
  });
});

describe('what fliers build', () => {
  it('in pairs, with the tanks where their blast does not reach the Core', () => {
    const d = drawing('flier', makeRng(hash3(1, 2, 3)));
    const at = (kind: PartId): number[] => d.bays.flatMap((b) => b.fittings).filter((f) => 'kind' in f && f.kind === kind).map((f) => f.at);
    for (const kind of ['thruster', 'tank'] as const) for (const j of at(kind)) expect(at(kind)).toContain(k(-jointX(j), jointY(j)));
    expect(at('thruster').length).toBeGreaterThanOrEqual(8);
    expect(at('tank').length).toBeGreaterThanOrEqual(6);
    for (const j of at('tank')) expect(Math.sqrt(jointX(j) * jointX(j) + jointY(j) * jointY(j)) * GRID).toBeGreaterThanOrEqual(90);
  });

  it('thrusters enough to fly or none, in every round and at every level; the others have neither these nor tanks', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const { s, seat } = grown('terraces', 4, 9, level, (now) => {
        for (const r of now.rigs) {
          if (!isFlier(now, r.seat)) { expect(count(r, 'thruster', 'tank'), `${level} ${r.seat}`).toBe(0); continue; }
          if (count(r, 'thruster') > 0) expect(flightOf(r).lift / flightOf(r).mass, `${level}, round ${now.round}`).toBeGreaterThan(1.25);
          else expect(count(r, 'tank')).toBe(0);
          expect(mirrored(r, 'thruster') && mirrored(r, 'tank')).toBe(true);
        }
      });
      const rig = s.rigs[seat]!;
      expect(flightOf(rig).flies, level).toBe(true);
      expect(count(rig, 'tank'), level).toBeGreaterThanOrEqual(2);
      expect(count(rig, 'cannon', 'scatter', 'cluster', 'mortar', 'drill', 'railgun', 'howitzer'), level).toBeGreaterThanOrEqual(2);
    }
  }, 60000);
});

describe('how they fly', () => {
  it('to other places by themselves, and land without breaking anything, at every level', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      let far = 0;
      for (const map of ['quarry', 'longgorge']) {
        const { s, seat } = grown(map, 6, 5, level);
        // Far outside the coming safe area: it has to get away from here.
        const me = s.rigs[seat]!;
        const dir = me.x < (s.ruin.left + s.ruin.right) / 2 ? 1 : -1;
        s.ruin = { ...s.ruin, next: { ...s.ruin.next, ...(dir > 0 ? { left: me.x + 700 } : { right: me.x - 700 }) } };
        const c = start(s);
        const bot = new LiveBot(seat, level);
        const w = c.world, r = c.rigOf[seat]!;
        let air = 0;
        play(c, bot, 1500, () => { if (!grounded(w, r)) air++; });
        expect(w.rigAlive[r], `${level} ${map}`).toBe(1);
        expect(w.rigOut[r], `${level} ${map}`).toBe(0);
        expect(broken(c, seat), `${level} ${map}`).toBeLessThanOrEqual(2);
        if (air > 100) far += (w.jx[w.rigCore[r]!]! - me.x) * dir;
      }
      expect(far, level).toBeGreaterThan(300);
    }
  }, 60000);

  it('thrown high up they come down softly and in time, with little fuel left', () => {
    const { s, seat } = grown('quarry', 6, 5, 'easy');
    const c = start(s);
    const w = c.world, r = c.rigOf[seat]!;
    const x = s.rigs[seat]!.x;
    for (let i = 0; i < 40; i++) stepCombat(c);
    const high = Math.min(450, w.jy[w.rigCore[r]!]! - 450);
    expect(high).toBeGreaterThan(200);
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) { w.jy[j] = w.jy[j]! - high; w.jpy[j] = w.jy[j]!; }
    c.runs.find((q) => q.seat === seat)!.fuel = 150 * 60;
    expect(flies(c, seat)).toBe(true);
    let hard = 0;
    let down = false;
    play(c, new LiveBot(seat, 'easy'), 500, () => { if (!down && grounded(w, r)) down = true; if (!down) hard = w.jvy[w.rigCore[r]!]!; });
    expect(down).toBe(true);
    expect(hard).toBeLessThan(190);
    expect(broken(c, seat)).toBeLessThanOrEqual(1);
    expect(Math.abs(rigTilt(w, r))).toBeLessThan(45);
    expect(Math.abs(w.jx[w.rigCore[r]!]! - x)).toBeLessThan(900);
  }, 60000);

  it('leap aside from a shell that is about to come down on them, not from others', () => {
    const { s, seat } = grown('quarry', 6, 5, 'hard');
    s.wind = 0;
    /** Is it told of a shell that starts here, this fast, fired by this seat? */
    const told = (dx: number, dy: number, vx: number, vy: number, by: number): { c: Combat; wings: Wings; shell: { x: number; y: number } | null } => {
      const c = start(s);
      for (let i = 0; i < 40; i++) stepCombat(c);
      const w = c.world, r = c.rigOf[seat]!, j = w.rigCore[r]!;
      const wings = new Wings(shapeOf(s.rigs[seat]!), r, { speed: 270, lean: 36, band: 14, risks: 0.8 }, true);
      expect(wings.threat(c, seat)).toBe(null);
      launch(w, shellIndex('cannon'), w.jx[j]! + dx, w.jy[j]! + dy, vx, vy, c.rigOf[by]!, 0);
      return { c, wings, shell: wings.threat(c, seat) };
    };
    const other = (seat + 1) % 5;
    const { c, wings, shell } = told(-330, -420, 240, 60, other);
    expect(shell).not.toBe(null);
    // Only once for each.
    expect(wings.threat(c, seat)).toBe(null);
    wings.dodge(c, shell!);
    expect(wings.fly(c, seat, false)!.burn).toBe(true);
    // Flying away from it, too close already, its own.
    expect(told(-330, -420, -240, 60, other).shell).toBe(null);
    expect(told(-60, -40, 330, 200, other).shell).toBe(null);
    expect(told(-330, -420, 240, 60, seat).shell).toBe(null);
  }, 60000);
});
