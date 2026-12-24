// What the player at the screen gets to know of rigs in the dark: whole battles of bots, and at every tick what
// the picture, the camera, the overview and the summary make of them against what the rules allow.
import { beforeAll, describe, expect, it } from 'vitest';
import { botPlan } from '../../../bots/plan';
import { Renderer } from '../../../render/index';
import { calls, fakeCanvas, installFakeDom } from '../../../render/__tests__/fakeCanvas';
import { BattleSound } from '../../../audio/battle';
import type { Output } from '../../../audio/battle';
import { combatDone, createMatch, finishCombat, giveLive, jointKey, seesNow, startCombat, stepCombat } from '../../../sim/index';
import type { Combat, MatchState, Plan } from '../../../sim/index';
import { GLOW_SIGHT, SEE_ALL_ROUND } from '../../../sim/constants';
import { EV, EV_STRIDE, explodeAt, jointOf } from '../../../sim/physics';
import { BattleCam } from '../battleCam';
import { spotsOf } from '../miniMap';
import { ShotLog } from '../shotLog';

beforeAll(installFakeDom);

const names = (i: number): string => `Seat${i}`;

/** One player's screen, checked tick by tick against the rules themselves. */
class Watch {
  readonly r = new Renderer(fakeCanvas(), { quality: 2 });
  readonly cam: BattleCam;
  readonly log: ShotLog;
  readonly bad: string[] = [];
  /** Things seen, so that the test cannot pass by showing nothing; and how much there was to hide. */
  shown = 0;
  dark = 0;
  private readonly hiddenFor = new Int32Array(32);
  private places: { x: number; y: number; until: number }[] = [];
  private readonly mayFollow = new Set<number>();
  readonly met = new Set<number>();
  constructor(readonly c: Combat, readonly seat: number) {
    this.r.resize(1600, 900, 1);
    this.r.load(c.world, { map: c.before.map, seed: c.before.seed, names: c.before.rigs.map((_, i) => names(i)), you: seat });
    this.r.look(c, seat, true);
    c.world.rigSeat.forEach((s, i) => { if (i < c.world.nr && !seesNow(c, seat, s) && this.r.rigs.shown[i] !== 0) this.bad.push(`rig ${s} in the first picture`); });
    this.cam = new BattleCam(this.r.camera, () => false);
    this.cam.eyes = this.r.eyes;
    this.cam.begin(true);
    this.cam.follow = 'action';
    this.log = new ShotLog(c, seat, names);
  }

  tick(): void {
    const { c, seat, r } = this, w = c.world, me = c.rigOf[seat]!, mine = w.rigCore[me]!;
    const all = w.rigAlive[me] === 0 || c.before.round >= SEE_ALL_ROUND;
    const sees = (i: number): boolean => seesNow(c, seat, w.rigSeat[i]!);
    const dist = (x: number, y: number, j: number): number => Math.hypot(w.jx[j]! - x, w.jy[j]! - y);
    for (let i = 0; i < w.nr; i++) { this.hiddenFor[i] = sees(i) ? 0 : this.hiddenFor[i]! + 1; if (sees(i)) this.met.add(w.rigSeat[i]!); }
    r.look(c, seat);
    // (Only what this tick makes is new: smoke goes on rising where something burned that was seen.)
    const fx = r.effects;
    for (const p of [fx.flares, fx.puffs, fx.sparks, fx.clods, fx.pieces, fx.rings, fx.flashes, fx.bolts, fx.smokers, fx.hits]) for (let i = 0; i < p.n; i++) if (p.age[i] === 0) p.age[i] = 1e-6;
    r.tick(w);
    const was = { x: r.camera.tx, y: r.camera.ty };
    this.cam.take(w);
    this.cam.update(w, me, -1, sees);
    const moved = Math.hypot(r.camera.tx - was.x, r.camera.ty - was.y) > 0.5;
    this.log.take();
    // Shells: own ones, those within sight, and those of somebody in sight as far as a flash is seen.
    const own: { x: number; y: number }[] = [];
    for (let i = 0; i < w.shId.length; i++) {
      const id = w.shId[i]!, x = w.shX[i]!, y = w.shY[i]!, d = dist(x, y, mine);
      if (id >= w.shSerial || (id === 0 && x === 0 && y === 0)) continue;
      if (w.shOwner[i] === me) own.push({ x, y }, { x: w.shPX[i]!, y: w.shPY[i]! });
      const near = d <= c.range[seat]!, may = all || w.shOwner[i] === me || near || (d <= c.range[seat]! * GLOW_SIGHT && (this.mayFollow.has(id) || sees(w.shOwner[i]!)));
      if (may) this.mayFollow.add(id); else this.mayFollow.delete(id);
      if (r.eyes.shell(i) && !may) this.bad.push(`tick ${c.tick}: shell of ${w.shOwner[i]}`);
      if (w.shLive[i] !== 0 && may) this.places.push({ x, y, until: c.tick + 240 });
    }
    for (let n = 0; n < w.nev; n++) { const o = n * EV_STRIDE; if (w.events[o] === EV.EXPLOSION && w.events[o + 5] === me) own.push({ x: w.events[o + 1]!, y: w.events[o + 2]! }); }
    /** Whether something at a place may be shown: within sight, around a rig in sight, or where an own shell is. (With room for how far sparks start from their middle.) */
    const may = (x: number, y: number): boolean => {
      if (all || dist(x, y, mine) <= c.range[seat]! + 160 || own.some(p => Math.hypot(p.x - x, p.y - y) < 260)) return true;
      for (let i = 0; i < w.nr; i++) if (sees(i) && dist(x, y, w.rigCore[i]!) < 480) return true;
      return false;
    };
    for (let n = 0; n < w.nev; n++) { const o = n * EV_STRIDE, k = w.events[o]!; if (k === EV.EXPLOSION || k === EV.TANK || k === EV.CORE_LOST || k === EV.CORE_OUT) { if (may(w.events[o + 1]!, w.events[o + 2]!)) this.places.push({ x: w.events[o + 1]!, y: w.events[o + 2]!, until: c.tick + 240 }); else this.dark++; } }
    // A side of the map that breaks off is seen by everybody.
    const falls = w.newCarves.some(k => k.shape === 'fall') && c.before.ruin.kind === 'crumble';
    const e = r.effects;
    const fresh = (what: string, p: { n: number; age: Float32Array }, x: Float32Array, y: Float32Array): void => {
      for (let i = 0; i < p.n; i++) {
        if (p.age[i] !== 0) continue;
        if (may(x[i]!, y[i]!)) this.shown++; else if (!falls) this.bad.push(`tick ${c.tick}: ${what} at ${Math.round(x[i]!)}, ${Math.round(y[i]!)}`);
      }
    };
    fresh('flare', e.flares, e.flares.col.x, e.flares.col.y); fresh('smoke', e.puffs, e.puffs.col.x, e.puffs.col.y); fresh('spark', e.sparks, e.sparks.col.x, e.sparks.col.y);
    fresh('clod', e.clods, e.clods.col.x, e.clods.col.y); fresh('splinter', e.pieces, e.pieces.col.x, e.pieces.col.y); fresh('ring', e.rings, e.rings.col.x, e.rings.col.y);
    fresh('light', e.flashes, e.flashes.col.x, e.flashes.col.y); fresh('bolt', e.bolts, e.bolts.col.x0, e.bolts.col.y0); fresh('fire', e.smokers, e.smokers.col.x, e.smokers.col.y); fresh('shield', e.hits, e.hits.col.x, e.hits.col.y);
    for (let i = 0; i < e.domes.length && i < w.nd; i++) if (e.domes[i]!.on && !sees(w.dRig[i]!)) this.bad.push(`tick ${c.tick}: shield`);
    if (c.tick % 6 === 0) {
      r.drawBattle({ alpha: 1, dt: 6 / 60, ruin: c.ruin, next: null });
      for (let i = 0; i < w.nr; i++) if (this.hiddenFor[i]! > 60 && r.rigs.shown[i]! > 0.01) this.bad.push(`tick ${c.tick}: rig ${i} drawn`);
    }
    // The camera goes only where something may be seen (and stays there a while).
    this.places = this.places.filter(p => p.until >= c.tick);
    const at = r.camera, close = (x: number, y: number): boolean => Math.abs(x - at.tx) < 1700 && Math.abs(y - at.ty) < 1300;
    let ok = this.places.some(p => close(p.x, p.y)) || c.tick < 3;
    for (let i = 0; i < w.nr; i++) if (sees(i) && close(w.jx[w.rigCore[i]!]!, w.jy[w.rigCore[i]!]!)) ok = true;
    if (moved && !ok) this.bad.push(`tick ${c.tick}: camera at ${Math.round(at.tx)}, ${Math.round(at.ty)}`);
    for (const s of spotsOf(c, seat, i => i)) {
      const i = c.rigOf[s.color]!, k = c.known[seat]![s.color];
      const right = s.now ? sees(i) : k !== null && k !== undefined && s.x === k.x && s.y === k.y;
      if (!right) this.bad.push(`tick ${c.tick}: overview shows ${s.color}`);
    }
  }
}

describe('rigs in the dark', () => {
  it('nothing of them reaches the picture, the camera, the overview or the summary', () => {
    let shown = 0, dark = 0, battles = 0;
    // (Chosen because much of the fighting is out of sight of those who watch. When the rules of the battle change, so does
    // that: then look for others, rather than ask for less.)
    for (const [map, seed, rounds] of [['longgorge', 22, 3], ['terraces', 22, 2]] as const) {
      let s: MatchState = createMatch({ map, seed, seats: 8 });
      for (let round = 0; round < rounds && !s.over; round++) {
        const plans = s.rigs.map(r => (r.alive ? botPlan(s, r.seat, (['easy', 'medium'] as const)[r.seat % 2]!) : null));
        const c = startCombat(s, plans);
        const views = s.rigs.filter((r, i) => r.alive && i % 3 === 0).map(r => new Watch(c, r.seat));
        while (!combatDone(c)) { stepCombat(c); for (const v of views) v.tick(); }
        for (const v of views) {
          expect([...new Set(v.bad)].slice(0, 8), `${map}, round ${s.round}, seat ${v.seat}`).toEqual([]);
          const known = s.known?.[v.seat]?.map((k, i) => (k ? i : -1)) ?? [];
          for (const text of [...v.log.reports().map(q => q.text), ...v.log.losses()]) for (const [, n] of text.matchAll(/Seat(\d)/g)) expect(v.met.has(Number(n)) || known.includes(Number(n)), text).toBe(true);
          shown += v.shown; dark += v.dark;
        }
        battles++;
        s = finishCombat(c);
      }
    }
    expect(battles).toBe(5);
    expect(shown).toBeGreaterThan(2000);
    expect(dark).toBeGreaterThan(60);
    expect(calls.drawImage).toBeGreaterThan(1000);
  }, 240_000);

  /** Two rigs in the open, `gap` apart, the rest out of the match; the second one's or the own first shot. */
  const duel = (gap: number, shooter: 0 | 1, angle: number, power: number, kind: 'cannon' | 'howitzer' = 'cannon'): Combat => {
    const s = createMatch({ map: 'longgorge', seed: 4, seats: 8 });
    s.round = 6;
    s.rigs.forEach((r, i) => { r.alive = i < 2; });
    for (const i of [0, 1]) Object.assign(s.rigs[i]!, { x: 5000 + i * gap, y: i ? 700 : 600 });
    const gun = jointKey(0, -5), r = s.rigs[shooter]!;
    r.parts = [...r.parts.filter(p => p.at !== gun), { at: gun, kind, facing: angle, wear: 0 }];
    const plan: Plan = { build: [], orders: [{ t: 'fire', at: 30, part: gun, angle, power }] };
    return startCombat(s, s.rigs.map((_, i) => (i === shooter ? plan : null)));
  };

  it('the camera stays when somebody far away shoots, and the sky only flickers at that side', () => {
    const c = duel(3400, 1, 45, 70), v = new Watch(c, 0);
    let flashes = 0;
    for (let i = 0; i < 60; i++) { stepCombat(c); v.tick(); flashes = Math.max(flashes, v.r.effects.far.n); if (v.r.effects.far.n) expect(v.r.effects.far.col.dir[0]).toBe(1); }
    expect(seesNow(c, 0, 1)).toBe(false);
    expect(Math.abs(v.r.camera.tx - 5000)).toBeLessThan(700);
    expect(flashes).toBe(1);
    expect(v.bad).toEqual([]);
  });

  it('neither the fire of thrusters nor a tank that goes up shows a rig far away in the dark', () => {
    const s = createMatch({ map: 'longgorge', seed: 4, seats: 8, live: true });
    s.round = 6;
    s.rigs.forEach((r, i) => { r.alive = i < 2; });
    for (const i of [0, 1]) Object.assign(s.rigs[i]!, { x: 5000 + i * 3400, y: i ? 700 : 600 });
    for (const [x, y, kind] of [[-2, 0, 'thruster'], [2, 0, 'thruster'], [-2, -2, 'thruster'], [2, -2, 'thruster'], [0, 2, 'tank']] as const) s.rigs[1]!.parts.push({ at: jointKey(x, y), kind, facing: 90, wear: 0 });
    const c = startCombat(s, s.rigs.map(() => null)), v = new Watch(c, 0), w = c.world, far = c.rigOf[1]!;
    let burnt = 0, tanks = 0;
    giveLive(c, { tick: 5, seat: 1, act: { t: 'burn', on: true } });
    for (let i = 0; i < 90; i++) {
      // (A shell of the second rig's own goes off beside its tank.)
      if (i === 60) { const j = jointOf(w, far, jointKey(0, 2)); for (let n = 0; n < 4; n++) explodeAt(w, w.jx[j]!, w.jy[j]! + 4, 0, far); }
      stepCombat(c); v.tick();
      burnt += w.rigBurn[far]!;
      for (let n = 0; n < w.nev; n++) if (w.events[n * EV_STRIDE] === EV.TANK) tanks++;
    }
    expect([seesNow(c, 0, 1), burnt > 30, tanks]).toEqual([false, true, 1]);
    expect(v.dark).toBeGreaterThan(0);
    expect(v.bad).toEqual([]);
  });

  it('a shot from the dark sounds the same wherever on that side it comes from', () => {
    const listen = (gap: number): string => {
      const c = duel(gap, 1, 45, 70), v = new Watch(c, 0), notes: string[] = [];
      const out: Output = { play: (sound, gain, cutoff, pan, delay) => { notes.push([c.tick, sound, gain.toFixed(4), Math.round(cutoff), pan.toFixed(4), delay.toFixed(4)].join()); }, level: () => undefined };
      const s = new BattleSound(out, () => 0.5), ear = { x: 5000, y: 600, k: 1, w: 1400 };
      for (let i = 0; i < 40; i++) { stepCombat(c); v.tick(); s.take(c.world, ear, null, v.r.eyes); }
      return notes.filter(q => Number(q.split(',')[0]) >= 30 && Number(q.split(',')[0]) <= 33).join(' ');
    };
    expect(listen(3400)).not.toBe('');
    expect(listen(3400)).toBe(listen(3000));
  });

  it('an own hit far away says that somebody was hit and how far off, not who', () => {
    let hits = 0;
    for (let angle = 30; angle <= 70 && hits < 2; angle += 2) for (const power of [70, 80, 90, 100]) {
      const c = duel(3200, 0, angle, power, 'howitzer'), log = new ShotLog(c, 0, names);
      let seen = false;
      for (let i = 0; i < 700 && !combatDone(c); i++) { stepCombat(c); log.take(); seen ||= seesNow(c, 0, 1); }
      const r = log.reports()[0];
      if (!r?.hit || seen) continue;
      hits++;
      expect(r.text).toMatch(/^hit somebody in the dark, 3\d\d0 away$/);
      expect(Math.abs(r.path.at(-2)! - 8200)).toBeLessThan(300);
    }
    expect(hits).toBeGreaterThan(0);
  });
});
