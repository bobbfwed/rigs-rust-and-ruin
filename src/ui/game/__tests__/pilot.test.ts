// What hands and keys send during a battle, against the real rules.
import { beforeEach, describe, expect, it } from 'vitest';
import { combatDone, coreState, createMatch, giveLive, jointKey, startCombat, stepCombat } from '../../../sim/index';
import type { Combat, LiveAct } from '../../../sim/index';
import { F_DEBRIS, jointOf, rigTilt } from '../../../sim/physics';
import { ARM_MS, Pilot, gauges, gunNow, takesRepeat } from '../pilot';

let clock = 0, sent: LiveAct[] = [], c: Combat, p: Pilot;
function begin(live: boolean): void {
  const s = createMatch({ map: 'terraces', seed: 5, seats: 2, ...(live ? { live: true as const } : {}) });
  s.rigs[0]!.parts.push({ at: jointKey(-2, -4), kind: 'cannon', facing: 90, wear: 0 });
  c = startCombat(s, [null, null]);
  clock = 0; sent = [];
  p = new Pilot((act) => { sent.push(act); giveLive(c, { tick: c.tick, seat: 0, act }); }, () => clock);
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
    expect(gauges(c, 0).jump).toBeLessThan(0.2);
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
    p.pick(c, 0, null);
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
  it('the same battle begun again goes on with what is held, and says it again; a new battle does not', () => {
    p.hold('right', true); p.level(); p.guards = true;
    run(30);
    const s = c.before, old = p.guns;
    c = startCombat(s, [null, null]);
    sent = [];
    p.begin(c, 0);
    run(2);
    expect([p.side, p.levelOn, p.guards, p.guns]).toEqual([1, true, true, old]);
    expect(sent).toEqual([{ t: 'drive', dir: 1 }, { t: 'brace', on: false }, { t: 'level', on: true }, { t: 'lean', to: null }, { t: 'burn', on: false }]);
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
    p.pick(c, 0, null);
    const [a, b] = p.guns as [number, number];
    p.pick(c, 0, a);
    lose(a);
    expect(p.guns).toEqual([b]);
    p.pick(c, 0, a);
    expect(p.guns).toEqual([b]);
    lose(b);
    expect(p.guns).toEqual([]);
  });
  it('says when the rig lies on its side, and Level gets it up again', () => {
    for (const deg of [90, -90, 170]) {
      begin(true);
      run(30);
      expect(p.lying).toBe(false);
      topple(deg);
      for (let i = 0; i < 300 && !p.lying; i++) run(1);
      expect([deg, p.lying]).toEqual([deg, true]);
      p.level();
      run(420);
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
  it('the gyro stays on until Level is pressed again, and leans while a key is held', () => {
    p.level(); p.hold('leanl', true); p.hold('leanl', false); p.level();
    expect(sent).toEqual([{ t: 'level', on: true }, { t: 'lean', to: -35 }, { t: 'lean', to: null }, { t: 'level', on: false }]);
  });
  /** The same battle with another device. */
  const fit = (gear: 'jets' | 'legs'): void => { const s = structuredClone(c.before); s.rigs[0]!.gear = gear; s.seed++; c = startCombat(s, [null, null]); p.begin(c, 0); run(20); sent = []; };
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
  it('side jets are held on and lean, like the gyro', () => {
    fit('jets');
    topple(80);
    p.level(); run(120);
    expect([sent, p.lying]).toEqual([[{ t: 'level', on: true }], false]);
    p.level(); p.hold('leanl', true); p.hold('leanl', false);
    expect(sent.slice(1)).toEqual([{ t: 'level', on: false }, { t: 'lean', to: -35 }, { t: 'lean', to: null }]);
  });
  it('says again what the battle has lost, after a second and not more often; and nothing if all is well', () => {
    p.hold('right', true); p.hold('brace', true); p.level(); p.hold('leanl', true);
    run(300);
    expect(sent.map(a => a.t)).toEqual(['drive', 'brace', 'level', 'lean']);
    // A new host has let go of everything.
    const me = c.runs.find(r => r.seat === 0)!, letGo = (): void => { me.dir = 0; me.brace = false; me.level = false; me.lean = null; };
    letGo(); sent = [];
    run(2);
    expect(sent).toEqual([{ t: 'drive', dir: 1 }, { t: 'brace', on: true }, { t: 'level', on: true }, { t: 'lean', to: -35 }]);
    run(5);
    expect([me.dir, me.brace, me.level, me.lean]).toEqual([1, true, true, -35]);
    // Words that never arrive: once a second for each.
    sent = [];
    for (let i = 0; i < 300; i++) { letGo(); run(1); }
    for (const t of ['drive', 'brace', 'level', 'lean']) expect([t, sent.filter(a => a.t === t).length]).toEqual([t, 5]);
    // Let go here, still held there.
    p.release(); p.level(); run(5); me.dir = 1; me.level = true; sent = [];
    run(70);
    expect(sent).toEqual([{ t: 'drive', dir: 0 }, { t: 'level', on: false }]);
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
  it('knows where a gun is and how far it turns', () => {
    const g = gunNow(c, 0, jointKey(-2, -4), 0)!;
    expect(g.angle).toBeGreaterThan(0);
    expect(gunNow(c, 0, jointKey(9, 9), 0)).toBeNull();
  });
});
