// Flying by hand, against the real rules: the button of the hop burns the thrusters of a rig that flies, in the air it
// leans, and whatever changes in the middle of the battle, nothing sticks. And what the building screen says about it.
import { beforeEach, describe, expect, it } from 'vitest';
import { FUEL_PER_TANK, FUEL_TANK, HOP_RELOAD, createMatch, flies, flightOf, giveLive, jointKey, startCombat, stepCombat } from '../../../sim/index';
import type { Combat, GearId, LiveAct, Rig } from '../../../sim/index';
import { F_DEBRIS, jointOf, rigTilt } from '../../../sim/physics';
import { flightWords, thrustOff } from '../building';
import { HARD, comesDown, fallsHard, impact, shortOf } from '../flightSigns';
import { LEAN, Pilot, gauges, steepest } from '../pilot';

let clock = 0, sent: LiveAct[] = [], c: Combat, p: Pilot;
/** The corners of the cradle: with a thruster on each even a heavy first rig flies. */
const CORNERS = [jointKey(-2, -2), jointKey(2, -2), jointKey(-2, 2), jointKey(2, 2)];
function begin(o: { thrusters?: number; tanks?: number; gear?: GearId } = {}): void {
  const s = createMatch({ map: 'terraces', seed: 5, seats: 2, live: true }), rig = s.rigs[0]!;
  for (const at of CORNERS.slice(0, o.thrusters ?? 4)) rig.parts.push({ at, kind: 'thruster', facing: 90, wear: 0 });
  for (let i = 0; i < (o.tanks ?? 0); i++) rig.parts.push({ at: jointKey(i % 2 ? 2 : -2, 0), kind: 'tank', facing: 90, wear: 0 });
  if (o.gear) rig.gear = o.gear;
  c = startCombat(s, [null, null]);
  clock = 0; sent = [];
  p = new Pilot((act) => { sent.push(act); giveLive(c, { tick: c.tick, seat: 0, act }); }, () => clock);
  p.begin(c, 0);
  p.look(c, 0);
}
const run = (n: number): void => { for (let i = 0; i < n; i++) { stepCombat(c); clock += 1000 / 60; p.look(c, 0); } };
const core = (): number => c.world.rigCore[c.rigOf[0]!]!;
const y = (): number => c.world.jy[core()]!;
const shootOff = (kind: string): void => { const at = c.rigs[0]!.parts.find(q => q.kind === kind && (c.world.jFlags[jointOf(c.world, c.rigOf[0]!, q.at)]! & F_DEBRIS) === 0)!.at; c.world.jFlags[jointOf(c.world, c.rigOf[0]!, at)]! |= F_DEBRIS; };

describe('a rig that flies', () => {
  beforeEach(() => begin());
  it('burns for as long as the button is held, without charging and without a pause between two', () => {
    run(30);
    expect([flies(c, 0), p.flies]).toEqual([true, true]);
    const from = y();
    p.hold('jump', true);
    expect([p.charge, sent]).toEqual([null, [{ t: 'burn', on: true }]]);
    run(60);
    expect(from - y()).toBeGreaterThan(20);
    expect(p.air).toBe(true);
    p.hold('jump', false); run(3); p.hold('jump', true); run(3); p.hold('jump', false);
    expect(sent.map(a => (a.t === 'burn' ? a.on : a.t))).toEqual([true, false, true, false]);
    run(5);
    expect(c.world.rigBurn[c.rigOf[0]!]).toBe(0);
  });
  it('leans by keys and by the stick in the air; on the ground the stick only drives', () => {
    p.pull = 1;
    run(2);
    expect(sent.filter(a => a.t === 'lean')).toEqual([]);
    p.hold('jump', true); run(40);
    expect(sent.filter(a => a.t === 'lean').at(-1)).toEqual({ t: 'lean', to: p.steep });
    p.pull = -0.4; run(1);
    expect(sent.at(-1)).toEqual({ t: 'lean', to: -20 });
    p.pull = 0; run(60);
    // (With thrust alone it has taken out its drift by then.)
    expect(p.leaning).toBeNull();
    begin(); run(2); p.hold('jump', true); run(20);
    p.hold('leanl', true); p.hold('leanr', true); run(43);
    // (A key knows no half pull: it leans less.)
    expect(sent.at(-1)).toEqual({ t: 'lean', to: 30 });
    begin(); run(2); p.hold('jump', true); run(20);
    p.hold('leanl', true); p.hold('leanr', true); run(2); p.hold('leanr', false); run(43);
    expect(sent.at(-1)).toEqual({ t: 'lean', to: -30 });
  });
  it('a key leans it more the longer it is held, and a short tap still moves it a little', () => {
    p.hold('jump', true); run(20);
    p.hold('leanr', true); run(1);
    const first = p.leaning!;
    run(20);
    const later = p.leaning!;
    run(40);
    expect([first, later > first && later < 30, p.leaning]).toEqual([10, true, 30]);
    begin();
    p.hold('jump', true); run(20);
    p.hold('leanr', true); run(3); p.hold('leanr', false);
    expect(p.leaning).toBe(30);
    let most = 0;
    for (let i = 0; i < 40; i++) { run(1); most = Math.max(most, -rigTilt(c.world, c.rigOf[0]!)); }
    expect(most).toBeGreaterThan(8);
    expect(most).toBeLessThan(25);
    // The page loses the keyboard in the middle of a tap: that ends as well.
    p.hold('leanl', true); p.release();
    expect(p.leaning).toBeNull();
  });
  it('thrust alone takes out the drift; without thrust it goes on as it flies', () => {
    const speed = (): number => c.world.bodyVx[c.world.jBody[core()]!]!, push = (v: number): void => { const w = c.world, r = c.rigOf[0]!; for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) w.jvx[j] = v; };
    p.hold('jump', true); run(25); push(150); run(1);
    expect(p.leaning).toBe(-15);
    p.hold('jump', false); run(1);
    expect(p.leaning).toBeNull();
    p.hold('jump', true); run(80);
    expect(Math.abs(speed())).toBeLessThan(75);
    expect(sent.filter(a => a.t === 'lean').length).toBeLessThan(20);
  });
  it('the mark on the ground is where it really comes down', () => {
    // (Low over its own start: there is nothing in the way there.)
    p.hold('jump', true); run(40); p.release();
    const w = c.world, r = c.rigOf[0]!;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) w.jvx[j] = 60;
    run(2);
    const to = comesDown(c, 0)!;
    expect(to).not.toBeNull();
    let n = 0;
    while (w.bodyTouch[w.jBody[core()]!] === 0 && n++ < 300) run(1);
    expect(Math.abs((w.rigX0[r]! + w.rigX1[r]!) / 2 - to.x)).toBeLessThan(35);
    expect(Math.abs(w.rigY1[r]! - to.y)).toBeLessThan(25);
  });
  it('a weak rig leans only as far as its thrust still carries it', () => {
    expect([steepest(1.15), steepest(1.3), steepest(3)]).toEqual([20, 34, 45]);
    for (const power of [1.15, 1.3, 1.5, 2]) expect(power * Math.cos((steepest(power) * Math.PI) / 180)).toBeGreaterThan(1.04);
  });
  it('just before it touches down it leans only a little, whatever is held, and does not end on its side', () => {
    for (const side of ['leanl', 'leanr'] as const) {
      begin({ thrusters: 2 }); run(20);
      p.hold('jump', true); run(45); p.hold(side, true);
      let last: number | null = null, down = false;
      for (let i = 0; i < 300 && !down; i++) { p.hold('jump', c.world.bodyVy[c.world.jBody[core()]!]! > 90); last = p.leaning; run(1); down = i > 20 && c.world.bodyTouch[c.world.jBody[core()]!] !== 0; }
      expect([side, down, Math.abs(last ?? 0) <= 12]).toEqual([side, true, true]);
      p.release(); run(150);
      expect([side, Math.abs(rigTilt(c.world, c.rigOf[0]!)) < 40]).toEqual([side, true]);
    }
  });
  it('the page loses the keyboard: thrust and lean are let go', () => {
    p.hold('jump', true); p.hold('leanr', true); p.pull = 1; run(20);
    sent = [];
    p.release();
    expect(sent).toEqual([{ t: 'lean', to: null }, { t: 'burn', on: false }]);
    run(30);
    expect([p.burning, p.leaning]).toEqual([false, null]);
  });
  it('a thruster is shot off while it burns: it is let go, and no hop comes of the button that is still down', () => {
    run(10); p.hold('jump', true); run(30);
    sent = [];
    shootOff('thruster'); shootOff('thruster'); shootOff('thruster');
    run(3);
    expect(p.flies).toBe(false);
    expect(sent.filter(a => a.t === 'burn')).toEqual([{ t: 'burn', on: false }]);
    run(20); p.hold('jump', false); run(2);
    expect(sent.some(a => a.t === 'hop')).toBe(false);
    // Pressed anew it is a hop again.
    p.hold('jump', true); clock += 500; p.hold('jump', false);
    expect(sent.at(-1)).toMatchObject({ t: 'hop' });
  });
  it('is said again when the battle has lost it, once a second', () => {
    p.hold('jump', true); run(100);
    const me = c.runs.find(r => r.seat === 0)!;
    sent = [];
    me.burn = false; run(2);
    expect(sent).toEqual([{ t: 'burn', on: true }]);
    run(120);
    expect(sent.length).toBe(1);
  });
  it('the gauge: the seconds that the building screen gives, fewer while it burns, and it says when fuel comes back', () => {
    run(20);
    const a = gauges(c, 0);
    expect(a.seconds!).toBeCloseTo(flightOf(c.rigs[0]!).seconds, 0);
    expect([a.fuel, a.most, a.tank]).toEqual([FUEL_TANK, FUEL_TANK, FUEL_TANK]);
    p.hold('jump', true); run(60); p.hold('jump', false);
    const b = gauges(c, 0);
    // (Full thrust for a second: as much as it would take to stay up for a little over two.)
    expect(a.seconds! - b.seconds!).toBeGreaterThan(1.2);
    expect(a.seconds! - b.seconds!).toBeLessThan(3.5);
    expect(p.coming).toBe(false);
    for (let i = 0; i < 200 && !p.coming; i++) run(1);
    expect(p.coming).toBe(true);
  });
});

it('a lost tank takes its room for fuel along', () => {
  begin({ tanks: 2 });
  run(5);
  expect(gauges(c, 0).most).toBe(FUEL_TANK + 2 * FUEL_PER_TANK);
  shootOff('tank'); run(2);
  expect([gauges(c, 0).most, gauges(c, 0).tank]).toEqual([FUEL_TANK + FUEL_PER_TANK, FUEL_TANK + 2 * FUEL_PER_TANK]);
});

it('a rig that does not fly hops as before, and its button loads for the next one', () => {
  begin({ thrusters: 0 });
  run(20);
  expect([p.flies, gauges(c, 0).seconds]).toEqual([false, null]);
  p.hold('jump', true); clock += 300; p.hold('jump', false); run(4);
  expect(sent.filter(a => a.t === 'hop')).toHaveLength(1);
  expect(gauges(c, 0).hop).toBeLessThan(0.1);
  // In the air it can be leaned, too, whatever it is fitted with.
  begin({ thrusters: 0, gear: 'legs' });
  run(20); p.hold('jump', true); clock += 900; p.hold('jump', false); run(12);
  p.hold('leanr', true); run(20);
  expect(sent.at(-1)).toEqual({ t: 'lean', to: LEAN });
  expect(rigTilt(c.world, c.rigOf[0]!)).toBeLessThan(-5);
  run(HOP_RELOAD);
  expect(gauges(c, 0).hop).toBe(1);
});

it('a hop takes no more than there is: with half a tank left a long press still hops', () => {
  begin({ thrusters: 0 });
  run(20);
  c.runs.find(q => q.seat === 0)!.fuel = 60 * 60 + 30;
  expect(gauges(c, 0).fuel).toBe(60);
  p.hold('jump', true); clock += 2000;
  expect(p.charge!.power).toBe(60);
  p.hold('jump', false); run(12);
  expect(sent.at(-1)).toMatchObject({ t: 'hop', angle: 90, power: 60 });
  expect(gauges(c, 0).fuel).toBe(0);
});

describe('warnings in the air', () => {
  it('low fuel by seconds in the air, or by the share for a rig that only hops', () => {
    expect([shortOf(10, 0.1), shortOf(4, 0.9), shortOf(1, 0.9)]).toEqual(['no', 'low', 'dry']);
    expect([shortOf(null, 0.5), shortOf(null, 0.2), shortOf(null, 0.05)]).toEqual(['no', 'low', 'dry']);
  });
  it('falling: only when it will hit hard, and soon', () => {
    expect(impact(0, 200)).toEqual({ speed: 200, after: 0 });
    expect(impact(100, 0).speed).toBeCloseTo(268.3, 1);
    begin(); run(20);
    expect(fallsHard(c, 0)).toBe(false);
    const w = c.world, r = c.rigOf[0]!;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) { w.jy[j] = w.jy[j]! - 100; w.jvy[j] = 0; }
    w.bodyAwake[w.jBody[core()]!] = 1;
    run(10);
    expect(fallsHard(c, 0)).toBe(false);
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) w.jvy[j] = HARD - 20;
    run(1);
    expect(fallsHard(c, 0)).toBe(true);
  });
});

describe('what the building screen says about flying', () => {
  const rigWith = (...parts: Rig['parts']): Rig => { const rig = structuredClone(createMatch({ map: 'terraces', seed: 5, seats: 2 }).rigs[0]!); rig.parts.push(...parts); return rig; };
  const at = (x: number, yy: number, kind: 'thruster' | 'tank'): Rig['parts'][number] => ({ at: jointKey(x, yy), kind, facing: 90, wear: 0 });
  it('nothing without thruster or tank; hops, too heavy with both numbers, or seconds', () => {
    expect(flightWords(rigWith())).toBeNull();
    expect(flightWords(rigWith(at(2, -2, 'tank')))).toMatchObject({ text: 'Fuel for 2 full hops', tone: 'info' });
    const two = rigWith(...CORNERS.map(k => ({ at: k, kind: 'thruster' as const, facing: 90, wear: 0 })));
    expect(flightWords(two)).toMatchObject({ text: `Flies: ${Math.round(flightOf(two).seconds)} s on a full tank`, tone: 'good' });
    const heavy = rigWith(at(2, -2, 'thruster')); for (let i = 0; i < 9; i++) heavy.parts.push({ at: jointKey(i, -9), kind: 'giantwheel', facing: 0, wear: 0 });
    expect(flightWords(heavy)!.text).toMatch(/^Too heavy to fly: lifts \d+ of \d+$/);
    // It says what to do about it, and that is true.
    // Under half the gravity the same thrusters lift twice as much and burn half as long; under a stronger one they may not do.
    expect(flightWords(two, 0.5)!.text).toBe(`Flies: ${Math.round(flightOf(two).seconds * 2)} s on a full tank`);
    expect(flightWords(heavy, 0.1)!.tone).toBe('good');
    expect(flightWords(two, 3)!.text).toMatch(/^Too heavy to fly/);
    const n = Number(/^(\d+) more thrusters would do it$/.exec(flightWords(heavy)!.side!)![1]);
    for (let i = 1; i <= n; i++) { heavy.parts.push(at(-9, -i, 'thruster')); if (i < n) expect(flightWords(heavy)!.tone).toBe('warn'); }
    expect(flightWords(heavy)!.text).toMatch(/^Flies/);
    expect(flightWords(rigWith(at(2, 2, 'thruster')))!.side).toBe('One more thruster would do it');
  });
  it('thrusters beside the middle of the weight, and to which side', () => {
    const even = rigWith(at(2, -2, 'thruster'), at(-2, -2, 'thruster')), off = rigWith(at(4, -1, 'thruster'), at(2, 2, 'thruster'), at(2, 0, 'thruster'));
    expect(Math.abs(thrustOff(even)!)).toBeLessThan(2);
    expect([thrustOff(off)! > 10, flightWords(even)!.side, flightWords(off)!.side]).toEqual([true, null, 'Thrusters too far right: it tips over to the left']);
  });
  /** Six seconds in an empty sky, on full thrust or in bursts of half a second: how far it leans at most, to the right above 0. It counts as over from 60 degrees on. */
  const flown = (rig: Rig, bursts: boolean): number => {
    const s = createMatch({ map: 'quarry', seed: 7, seats: 4, live: true });
    s.rigs[3] = structuredClone(rig);
    const b = startCombat(s, [null, null, null, null]), w = b.world, r = b.rigOf[3]!, me = b.runs.find(q => q.seat === 3)!, down = w.terrain!.h * 2 - 120 - w.rigY1[r]!;
    // (No ground at all: what it hits would tip it over as well.)
    (w as { terrain: unknown }).terrain = null;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) w.jy[j] = w.jy[j]! + down;
    w.bodyAwake[w.jBody[w.rigCore[r]!]!] = 1;
    let worst = 0;
    for (let i = 0; i < 360 && w.rigY0[r]! > 330 && Math.abs(worst) < 60; i++) {
      me.fuel = 1e6; me.dry = false;
      if (i === 0 || (bursts && i % 30 === 0)) giveLive(b, { tick: b.tick, seat: 3, act: { t: 'burn', on: !bursts || i % 60 === 0 } });
      stepCombat(b);
      const lean = -rigTilt(w, r);
      if (Math.abs(lean) > Math.abs(worst)) worst = lean;
    }
    return worst;
  };
  it('and it is true: what is not warned of stays upright, a bit beside tips on long thrust only, too far beside tips at once', () => {
    const even = rigWith(at(-2, 0, 'thruster'), at(2, 0, 'thruster'));
    expect([flightWords(even)!.side, Math.abs(flown(even, false)) < 10]).toEqual([null, true]);
    // (Both on the same side of the Core.)
    const bit = rigWith(at(2, 0, 'thruster'), at(2, 2, 'thruster'));
    expect(flightWords(bit)!.side).toBe('Thrusters a bit right: long thrust tips it left');
    expect([flown(bit, false) < -20, Math.abs(flown(bit, true)) < 45]).toEqual([true, true]);
    for (const side of [1, -1]) {
      const far = rigWith(at(4 * side, -1, 'thruster'), at(2 * side, 0, 'thruster'), at(2 * side, 2, 'thruster'));
      expect(flightWords(far)!.side).toBe(`Thrusters too far ${side > 0 ? 'right' : 'left'}: it tips over to the ${side > 0 ? 'left' : 'right'}`);
      expect(flown(far, false) * side).toBeLessThan(-50);
      // Side jets hold even that.
      far.gear = 'jets';
      expect([flightWords(far)!.side, Math.abs(flown(far, false)) < 25]).toEqual([null, true]);
    }
  });
});
