// What hands and keys send during a battle, against the real rules.
import { beforeEach, describe, expect, it } from 'vitest';
import { combatDone, coreState, createMatch, createMission, giveLive, jointKey, startCombat, stepCombat } from '../../../sim/index';
import type { Combat, LiveAct } from '../../../sim/index';
import { F_DEBRIS, jointOf, rigTilt } from '../../../sim/physics';
import type { PartId } from '../../../sim/index';
import { RingThumb } from '../ring';
import { ARM_MS, Pilot, gauges, gunNow, nextShot, surgeOf, takesRepeat } from '../pilot';
import type { Hold } from '../pilot';

let clock = 0, sent: LiveAct[] = [], c: Combat, p: Pilot;
function begin(live: boolean, auto = true): void {
  const s = createMatch({ map: 'terraces', seed: 5, seats: 2, ...(live ? { live: true as const } : {}) });
  s.rigs[0]!.parts.push({ at: jointKey(-2, -4), kind: 'cannon', facing: 90, wear: 0 });
  c = startCombat(s, [auto ? null : { build: [], orders: [], auto: false }, null]);
  clock = 0; sent = [];
  p = new Pilot((act) => { sent.push(act); giveLive(c, { tick: c.tick, seat: 0, act }); }, () => clock);
  p.auto = auto;
  p.begin(c, 0);
  p.look(c, 0);
}
/** Ticks of the battle, with a look at it after each. */
const run = (n: number): boolean => { let torn = false; for (let i = 0; i < n && !combatDone(c); i++) { stepCombat(c); clock += 1000 / 60; torn = p.look(c, 0) || torn; } return torn; };
/** Lays the rig over by so many degrees, counter-clockwise above 0, a little above the ground. */
function topple(deg: number): void {
  const w = c.world, r = c.rigOf[0]!, core = w.rigCore[r]!, cx = w.jx[core]!, cy = w.jy[core]!, a = (deg * Math.PI) / 180;
  for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
    const dx = w.jx[j]! - cx, dy = w.jy[j]! - cy;
    w.jx[j] = cx + dx * Math.cos(a) + dy * Math.sin(a); w.jy[j] = cy - dx * Math.sin(a) + dy * Math.cos(a) - 12;
    w.jvx[j] = 0; w.jvy[j] = 0;
  }
}
const x = (): number => c.world.jx[c.world.rigCore[c.rigOf[0]!]!]!;

describe('a key that was down before the battle', () => {
  it('counts for what is held, never for a plain hop', () => {
    expect((['left', 'right', 'leanl', 'leanr', 'brace', 'fire', 'jump'] as const).filter(k => takesRepeat(k, false))).toEqual(['left', 'right', 'leanl', 'leanr']);
    expect(takesRepeat('jump', true)).toBe(true);
  });
  it('held through the end of one battle into the next it goes on driving; a shot has to be meant anew', () => {
    begin(true);
    const keys = new Map<string, Hold>([['KeyD', 'right'], ['Space', 'fire']]);
    p.hold('right', true, 'KeyD'); p.hold('fire', true, 'Space');
    const next = startCombat({ ...c.before, round: 2 }, [null, null]);
    p.begin(next, 0);
    sent = [];
    p.carryOver(keys, false);
    p.look(next, 0);
    expect(sent).toEqual([{ t: 'drive', dir: 1 }]);
    expect([...keys.keys()]).toEqual(['KeyD']);
    // And it ends when the key is let go.
    p.hold('right', false, 'KeyD');
    expect(sent.at(-1)).toEqual({ t: 'drive', dir: 0 });
  });
});

describe('the Core in a planned round', () => {
  beforeEach(() => begin(false));
  it('is thrown out only by two presses within a moment', () => {
    expect(p.mode).toBe('eject');
    expect(p.twice('eject', 90)).toBe(false);
    clock += ARM_MS + 1;
    expect(p.armed('eject')).toBe(false);
    expect(p.twice('eject', 90)).toBe(false);
    expect(sent).toEqual([]);
    expect(p.twice('eject', 90)).toBe(true);
    expect(run(3)).toBe(true);
    expect([coreState(c, 0), p.mode]).toEqual(['loose', 'core']);
  });
  it('is then steered: said only when it changes, and let go when the page loses the keyboard', () => {
    p.twice('eject', 90); p.twice('eject', 90);
    run(40);
    const from = x();
    sent = [];
    p.hold('right', true);
    run(90);
    expect(sent).toEqual([{ t: 'steer', x: 100 }]);
    expect(x() - from).toBeGreaterThan(30);
    p.hold('left', true);
    p.release();
    run(2);
    expect(sent.slice(1)).toEqual([{ t: 'steer', x: -100 }, { t: 'steer', x: 0 }]);
    p.hold('jump', true);
    expect(sent.at(-1)).toMatchObject({ t: 'jump', power: 100 });
    run(2);
    expect(gauges(c, 0).jump).toBe(false);
  });
  it('jumps the way it is steered, and for as long as the button is held at every landing', () => {
    p.twice('eject', 90); p.twice('eject', 90);
    run(300);
    const w = c.world, r = c.rigOf[0]!, up = (): number => -w.rigFuel[r]!;
    const before = up();
    sent = [];
    p.hold('jump', true);
    run(500);
    // 130 ticks in the air each time.
    expect(up() - before).toBe(4);
    // Told only when it is of use: on the way down and on the ground.
    expect(sent.filter(a => a.t === 'jump').length).toBeLessThan(30);
    p.hold('jump', false);
    run(140);
    const then = up();
    run(300);
    expect(up()).toBe(then);
    p.hold('left', true); p.hold('jump', true);
    const last = sent.at(-1)!;
    expect(last.t === 'jump' && last.angle).toBe(110);
    expect(p.jumpGoesOn).toBe(true);
  });
  it('nothing else of the rig answers', () => {
    sent = [];
    for (const k of ['left', 'fire', 'brace', 'leanl', 'jump'] as const) { p.hold(k, true); run(2); p.hold(k, false); }
    expect(sent).toEqual([]);
  });
});

describe('a whole rig in a live round', () => {
  beforeEach(() => begin(true));
  it('drives while the button is held', () => {
    const from = x();
    p.hold('right', true);
    run(120);
    p.hold('right', false);
    run(1);
    expect(x() - from).toBeGreaterThan(40);
    expect(sent.filter(a => a.t === 'drive')).toEqual([{ t: 'drive', dir: 1 }, { t: 'drive', dir: 0 }]);
  });
  it('fires for as long as it is held, as fast as each gun loads and no faster', () => {
    expect(p.guns.length).toBe(2);
    p.aim = { angle: 90, power: 40 };
    p.hold('fire', true);
    const serial = c.world.shSerial;
    run(600);
    const shells = c.world.shSerial - serial, asked = sent.filter(a => a.t === 'fire').length;
    expect(shells).toBeGreaterThanOrEqual(4);
    expect(asked).toBeLessThanOrEqual(shells + 2);
    p.hold('fire', false);
    sent = [];
    run(300);
    expect(sent).toEqual([]);
  });
  it('hops when the button is let go, further the longer it was held', () => {
    p.hold('jump', true);
    expect(sent).toEqual([]);
    clock += 450;
    const half = p.charge!.power;
    clock += 2000;
    expect([half > 60 && half < 85, p.charge!.power]).toEqual([true, 100]);
    p.hold('right', true);
    p.hold('jump', false);
    expect(sent.find(a => a.t === 'hop')).toMatchObject({ t: 'hop', angle: 55, power: 100 });
  });
  it('of left and right the one pressed last counts, and then the older one again', () => {
    p.hold('left', true); p.hold('right', true); p.hold('right', false); p.hold('left', false);
    expect(sent.map(a => (a.t === 'drive' ? a.dir : a.t))).toEqual([-1, 1, -1, 0]);
  });
  it('two keys for the same thing: it goes on until the last of them is let go', () => {
    p.hold('fire', true, 'Space'); p.hold('fire', true, 'mouse'); p.hold('fire', false, 'mouse');
    expect(p.held.has('fire')).toBe(true);
    p.hold('fire', false, 'Space');
    expect(p.held.has('fire')).toBe(false);
    // The page has lost the keyboard: a key let go later changes nothing.
    p.hold('right', true, 'KeyD'); p.release(); p.hold('right', true, 'finger1'); p.hold('right', false, 'KeyD');
    expect(p.side).toBe(1);
  });
  it('the ring and the Fire button hold the same: letting go of one does not let go of the other', () => {
    const ring = new RingThumb(p, 'finger2', () => true), out = (): void => { ring.move(0, -70, clock); clock += 200; ring.look(clock); };
    out();
    expect([p.held.has('fire'), p.aim]).toEqual([true, { angle: 90, power: 100 }]);
    p.hold('fire', true, 'finger1');
    ring.up();
    expect(p.held.has('fire')).toBe(true);
    out();
    p.hold('fire', false, 'finger1');
    const serial = c.world.shSerial;
    run(60);
    expect([p.held.has('fire'), c.world.shSerial > serial]).toEqual([true, true]);
    ring.up();
    expect(p.held.has('fire')).toBe(false);
  });
  it('the same battle begun again goes on with what is held, and says it again; a new battle does not', () => {
    p.hold('right', true); p.guards = true;
    run(30);
    const s = c.before, old = p.guns;
    c = startCombat(s, [null, null]);
    sent = [];
    p.begin(c, 0);
    run(2);
    expect([p.side, p.guards, p.guns]).toEqual([1, true, old]);
    expect(sent).toEqual([{ t: 'drive', dir: 1 }, { t: 'brace', on: false }, { t: 'level', on: false }, { t: 'lean', to: null }, { t: 'burn', on: false }]);
    p.hold('right', false);
    expect(sent.at(-1)).toEqual({ t: 'drive', dir: 0 });
    // Let go while the page had no connection: also then the rules hear of it.
    c = startCombat(s, [null, null]); sent = [];
    p.begin(c, 0);
    run(2);
    expect(sent).toContainEqual({ t: 'drive', dir: 0 });
    p.hold('right', true);
    c = startCombat({ ...s, round: s.round + 1 }, [null, null]);
    p.begin(c, 0);
    expect(p.side).toBe(0);
  });
  it('a gun that is shot off is no longer chosen, and the next one takes over', () => {
    const lose = (at: number): void => { const w = c.world; w.jFlags[jointOf(w, c.rigOf[0]!, at)]! |= F_DEBRIS; p.look(c, 0); };
    const [a, b] = p.guns as [number, number];
    p.pick(c, 0, a);
    lose(a);
    expect(p.guns).toEqual([b]);
    p.pick(c, 0, a);
    expect(p.guns).toEqual([b]);
    lose(b);
    expect(p.guns).toEqual([]);
  });
  it('says when the rig lies on its side, and gets up again once it is balanced', () => {
    for (const deg of [90, -90, 170]) {
      begin(true, false);
      run(30);
      expect(p.lying).toBe(false);
      topple(deg);
      for (let i = 0; i < 300 && !p.lying; i++) run(1);
      expect([deg, p.lying]).toEqual([deg, true]);
      p.setAuto(true);
      run(420);
      p.auto = false;
      expect([deg, p.lying, Math.abs(rigTilt(c.world, c.rigOf[0]!)) < 45]).toEqual([deg, false, true]);
    }
  });
  it('hops so that it comes down level, whichever way it goes', () => {
    const lies: string[] = [];
    let level = 0, all = 0;
    for (const side of ['left', 'right', null] as const) for (const held of [500, 2000]) {
      begin(true);
      run(60);
      p.hold('jump', true); clock += held;
      if (side) p.hold(side, true);
      p.hold('jump', false);
      if (side) p.hold(side, false);
      run(20);
      const w = c.world, root = w.jBody[w.rigCore[c.rigOf[0]!]!]!;
      let n = 0;
      while (w.bodyTouch[root] === 0 && n++ < 300) run(1);
      const lie = rigTilt(w, c.rigOf[0]!);
      all++; if (Math.abs(lie) <= 15) level++;
      lies.push(`${side} ${held}: ${lie} after ${n + 20} ticks, ${JSON.stringify(sent.find(a => a.t === 'hop'))}`);
    }
    expect(level, lies.join('\n')).toBeGreaterThanOrEqual(all - 1);
  });
  it('leans while a key is held, and only legs have something to press', () => {
    p.level(); p.hold('leanl', true); p.hold('leanl', false); p.level();
    expect(sent).toEqual([{ t: 'lean', to: -35 }, { t: 'lean', to: null }]);
  });
  /** The same battle with another device. */
  const fit = (gear: 'jets' | 'legs'): void => { const s = structuredClone(c.before); s.rigs[0]!.gear = gear; s.seed++; c = startCombat(s, [{ build: [], orders: [], auto: false }, null]); p.auto = false; p.begin(c, 0); run(20); sent = []; };
  it('legs do it once for every press, and need to load again', () => {
    fit('legs');
    expect([p.gear, gauges(c, 0).level]).toEqual(['legs', 1]);
    topple(80);
    run(60);
    sent = [];
    p.level();
    run(6);
    expect(gauges(c, 0).levelling).toBe(true);
    run(60);
    // (Taken back after a moment: otherwise it would be said again after a lost connection.)
    expect(sent).toEqual([{ t: 'level', on: true }, { t: 'level', on: false }]);
    expect(gauges(c, 0).level).toBeLessThan(1);
  });
  it('legs are told anew by every press, however quickly they come', () => {
    fit('legs');
    for (let i = 0; i < 6; i++) { p.level(); run(9); }
    expect([sent.filter(a => a.t === 'level' && a.on).length, sent.filter(a => a.t === 'level' && !a.on).length]).toEqual([6, 0]);
    run(30);
    expect(sent.at(-1)).toEqual({ t: 'level', on: false });
  });
  it('side jets set the rig up when it is balanced, and lean it, like the gyro', () => {
    fit('jets');
    topple(80);
    p.setAuto(true); run(120);
    expect([sent, p.lying]).toEqual([[{ t: 'auto', on: true }], false]);
    p.level(); p.hold('leanl', true); p.hold('leanl', false);
    expect(sent.slice(1)).toEqual([{ t: 'lean', to: -35 }, { t: 'lean', to: null }]);
  });
  it('says again what the battle has lost, after a second and not more often; and nothing if all is well', () => {
    p.hold('right', true); p.hold('brace', true); p.hold('leanl', true);
    run(300);
    expect(sent.map(a => a.t)).toEqual(['drive', 'brace', 'lean']);
    // A new host has let go of everything.
    const me = c.runs.find(r => r.seat === 0)!, letGo = (): void => { me.dir = 0; me.brace = false; me.lean = null; };
    letGo(); sent = [];
    run(2);
    expect(sent).toEqual([{ t: 'drive', dir: 1 }, { t: 'brace', on: true }, { t: 'lean', to: -35 }]);
    run(5);
    expect([me.dir, me.brace, me.lean]).toEqual([1, true, -35]);
    // Words that never arrive: once a second for each.
    sent = [];
    for (let i = 0; i < 300; i++) { letGo(); run(1); }
    for (const t of ['drive', 'brace', 'lean']) expect([t, sent.filter(a => a.t === t).length]).toEqual([t, 5]);
    // Let go here, still held there.
    p.release(); run(5); me.dir = 1; sent = [];
    run(70);
    expect(sent).toEqual([{ t: 'drive', dir: 0 }]);
  });
  it('the same for shields, as long as there is something left of them', () => {
    const s = structuredClone(c.before);
    s.rigs[0]!.parts.push({ at: s.rigs[0]!.beams.map(b => b.b).find(k => !s.rigs[0]!.parts.some(q => q.at === k))!, kind: 'dome', facing: 90, wear: 0 }); s.seed++;
    c = startCombat(s, [null, null]); p.begin(c, 0); run(5);
    p.setGuards(c, 0, true); run(70);
    const g = c.guards.find(q => q.seat === 0)!;
    expect(g.held).toBe(true);
    g.held = false; sent = [];
    run(3);
    expect(sent).toEqual([{ t: 'guard', part: g.key, on: true }]);
    expect(g.held).toBe(true);
    g.used = 1e6; g.held = false; sent = [];
    run(130);
    expect(sent).toEqual([]);
  });
  it('a loose Core that steers by itself is left to it, one that was let go by a new host is not', () => {
    p.twice('eject', 90); p.twice('eject', 90); run(200);
    expect(sent.filter(a => a.t === 'steer')).toEqual([]);
    p.hold('right', true); run(80);
    const me = c.runs.find(r => r.seat === 0)!;
    me.steer = 0; sent = [];
    run(3);
    expect(sent).toEqual([{ t: 'steer', x: 100 }]);
  });
  it('says when it is stuck: it drives, and gets nowhere for a second and a half', () => {
    const w = c.world, r = c.rigOf[0]!;
    /** Held where it is, as if by a hole. */
    const held = (n: number): void => { const j0 = w.rigJ0[r]!, xs = Array.from(w.jx.slice(j0, w.rigJ1[r]!)); for (let i = 0; i < n; i++) { run(1); xs.forEach((v, k) => { w.jx[j0 + k] = v; w.jvx[j0 + k] = 0; }); } };
    held(200);
    expect(p.stuck).toBe(false);
    p.hold('right', true);
    held(60);
    expect(p.stuck).toBe(false);
    held(40);
    expect([p.stuck, p.smallWheels]).toEqual([true, true]);
    p.hold('right', false);
    held(60);
    expect(p.stuck).toBe(true);
    held(90);
    expect(p.stuck).toBe(false);
  });
  it('is not stuck while it backs off from what it has pushed against', () => {
    const w = c.world, r = c.rigOf[0]!, j0 = w.rigJ0[r]!, j1 = w.rigJ1[r]!, xs = Array.from(w.jx.slice(j0, j1));
    /** Every tick at a speed along the ground. */
    const at = (n: number, v: number): void => { for (let i = 0; i < n; i++) { run(1); for (let j = j0; j < j1; j++) { xs[j - j0]! += v / 60; w.jx[j] = xs[j - j0]!; w.jvx[j] = v; } } };
    p.hold('right', true);
    at(85, 0);
    p.hold('right', false); p.hold('left', true);
    at(10, -100);
    expect(p.stuck).toBe(false);
    at(40, -100);
    expect(p.stuck).toBe(false);
    // Held again, it is.
    at(100, 0);
    expect(p.stuck).toBe(true);
  });
  it('speaks of bigger wheels only where the shop has them', () => {
    const small = (id: string): boolean => { const s = createMission(id), b = startCombat(s, s.rigs.map(() => null)), q = new Pilot(() => undefined, () => 0); q.begin(b, 0); q.look(b, 0); return q.smallWheels; };
    expect(['s1m03', 's1m08', 's3m02'].map(small)).toEqual([true, true, true]);
    // (Nothing but the small ones for sale, or nothing at all.)
    expect(['s1m04', 's1m05', 's2m07'].map(small)).toEqual([false, false, false]);
  });
  it('fires all guns unless the player chooses, and a choice holds for the match', () => {
    const cannon = c.before.rigs[0]!.parts.find(q => q.kind === 'cannon')!, J = [...new Set(c.before.rigs[0]!.beams.flatMap(b => [b.a, b.b]))].filter(k => !c.before.rigs[0]!.parts.some(q => q.at === k));
    /** The next round, with these guns bought. */
    const next = (...kinds: PartId[]): number[] => {
      const s = structuredClone(c.before);
      s.round++;
      const at = kinds.map((kind) => { const k = J.shift()!; s.rigs[0]!.parts.push({ at: k, kind, facing: cannon.facing, wear: 0 }); return k; });
      c = startCombat(s, [null, null]);
      p.begin(c, 0); p.look(c, 0);
      return at;
    };
    const every = (): number[] => c.rigs[0]!.parts.filter(q => ['cannon', 'mortar', 'scatter'].includes(q.kind)).map(q => q.at);
    expect([p.guns, p.allGuns]).toEqual([every(), true]);
    const [mortar] = next('mortar') as [number];
    expect([p.guns.length, p.guns.includes(mortar), p.guns]).toEqual([3, true, every()]);
    // One gun, and what is bought later does not join.
    p.press(c, 0, mortar);
    next('scatter');
    expect([p.guns, p.allGuns]).toEqual([[mortar], false]);
    // The same again: all of its kind; it is the only one, so all there are.
    p.press(c, 0, mortar);
    expect(p.guns).toEqual(every());
    const cannons = c.rigs[0]!.parts.filter(q => q.kind === 'cannon').map(q => q.at);
    p.press(c, 0, cannons[0]!); expect(p.guns).toEqual([cannons[0]]);
    p.press(c, 0, cannons[0]!); expect(p.guns).toEqual(cannons);
    const [more] = next('cannon') as [number];
    expect(p.guns).toEqual([...cannons, more]);
    p.press(c, 0, mortar);
    expect(p.guns).toEqual([mortar]);
    // Another match begins with all of them.
    c = startCombat({ ...c.before, seed: c.before.seed + 1, round: 1 }, [null, null]);
    p.begin(c, 0); p.look(c, 0);
    expect([p.allGuns, p.guns]).toEqual([true, every()]);
  });
  it('the arrow stands at a gun that can turn that far, and stays there as long as it can', () => {
    const s = structuredClone(c.before), free = [...new Set(s.rigs[0]!.beams.flatMap(b => [b.a, b.b]))].find(k => !s.rigs[0]!.parts.some(q => q.at === k))!;
    s.seed++;
    s.rigs[0]!.parts = s.rigs[0]!.parts.filter(q => q.kind !== 'cannon' || q.at === jointKey(-2, -4));
    s.rigs[0]!.parts.push({ at: free, kind: 'railgun', facing: 0, wear: 0 });
    c = startCombat(s, [null, null]); p.begin(c, 0);
    const cannon = jointKey(-2, -4), at = (angle: number): number | undefined => { p.aim = { angle, power: 60 }; for (let i = 0; i < 3; i++) { clock += 500; p.look(c, 0); } return p.lead; };
    expect(at(90)).toBe(cannon);
    expect(at(35)).toBe(cannon);
    expect(at(0)).toBe(free);
    expect(at(10)).toBe(free);
    expect(at(120)).toBe(cannon);
  });
  it('says when the next shot comes, of the gun that is ready first', () => {
    const free = [...new Set(c.before.rigs[0]!.beams.flatMap(b => [b.a, b.b]))].find(k => !c.before.rigs[0]!.parts.some(q => q.at === k))!, s = structuredClone(c.before);
    s.seed++; s.rigs[0]!.parts.push({ at: free, kind: 'scatter', facing: 90, wear: 0 });
    c = startCombat(s, [null, null]); p.begin(c, 0); p.look(c, 0);
    expect(nextShot(c, 0, p.guns)).toEqual({ ready: 1, ticks: 0 });
    // Switched off by an EMP: the others count, and if there is none, no countdown that stands still.
    const r = c.rigOf[0]!, emp = (g: number, ticks: number): void => { c.offUntil[jointOf(c.world, r, g)] = c.tick + ticks; };
    emp(free, 50);
    expect(nextShot(c, 0, p.guns)).toEqual({ ready: 1, ticks: 0 });
    for (const g of p.guns) emp(g, 50);
    expect(nextShot(c, 0, p.guns)).toBe('off');
    run(51);
    expect(nextShot(c, 0, p.guns)).toEqual({ ready: 1, ticks: 0 });
    p.hold('fire', true); run(3); p.hold('fire', false); run(30);
    const at = (guns: readonly number[]): { ready: number; ticks: number } => { const q = nextShot(c, 0, guns); if (!q || q === 'off') throw new Error('no gun'); return q; }, n = at(p.guns), slow = at(p.guns.filter(g => g !== free));
    expect([n.ticks > 100 && n.ticks < 150, slow.ticks > 190, n.ready > slow.ready]).toEqual([true, true, true]);
    expect(nextShot(c, 0, [])).toBeNull();
  });
  it('balancing begins as the plan says, is said when it is switched, and again if the battle has lost it', () => {
    run(5);
    expect([gauges(c, 0).righting, sent]).toEqual([false, []]);
    p.setAuto(false);
    expect(sent).toEqual([{ t: 'auto', on: false }]);
    run(80);
    const me = c.runs.find(r => r.seat === 0)!;
    expect([me.auto, sent.length]).toEqual([false, 1]);
    // A new host begins with it on.
    me.auto = true; sent = [];
    run(3);
    expect([sent, me.auto]).toEqual([[{ t: 'auto', on: false }], false]);
    // The plan could not say it (none was handed in): the first word of the next battle does.
    sent = [];
    c = startCombat({ ...c.before, round: c.before.round + 1 }, [null, null]); p.begin(c, 0); run(3);
    expect([sent, c.runs.find(r => r.seat === 0)!.auto]).toEqual([[{ t: 'auto', on: false }], false]);
    sent = [];
    c = startCombat({ ...c.before, round: c.before.round + 1 }, [{ build: [], orders: [], auto: false }, null]); p.begin(c, 0); run(3);
    expect(sent).toEqual([]);
  });
  it('auto-upright gets a rig up that has fallen over, and the button can show it', () => {
    run(30); topple(90);
    let seen = false;
    for (let i = 0; i < 480; i++) { run(1); seen ||= gauges(c, 0).righting; }
    expect([seen, p.lying, Math.abs(rigTilt(c.world, c.rigOf[0]!)) < 45]).toEqual([true, false, true]);
  });
  it('knows where a gun is and how far it turns', () => {
    const g = gunNow(c, 0, jointKey(-2, -4), 0)!;
    expect(g.angle).toBeGreaterThan(0);
    expect(gunNow(c, 0, jointKey(9, 9), 0)).toBeNull();
  });
});

describe('the beam of the Core', () => {
  it('is ready, then used up; a Core that would not survive it is called too weak, and the battle refuses it as well', () => {
    begin(true);
    const r = c.rigOf[0]!, hp = c.world.rigHp[r]!;
    expect(surgeOf(c, 0)).toBe('ready');
    c.world.rigHp[r] = 0.15;
    expect(surgeOf(c, 0)).toBe('weak');
    giveLive(c, { tick: c.tick, seat: 0, act: { t: 'surge', angle: 90 } });
    run(2);
    expect(c.runs.find(q => q.seat === 0)!.surged).toBe(false);
    c.world.rigHp[r] = hp;
    giveLive(c, { tick: c.tick, seat: 0, act: { t: 'surge', angle: 90 } });
    run(2);
    expect(surgeOf(c, 0)).toBe('used');
  });
});
