import { describe, expect, it } from 'vitest';
import { JET_PUSH, LEG_REACH, PARTS } from '../constants';
import { F_JET, F_TRACK, addLeg, addRig, createWorld, hashWorld, leanTo, makeTrack, rigMass, rigTilt, setControls, setJet, setLeg, step } from '../physics';
import type { World } from '../physics';
import { addTrial, crawlerRig, jetRig, layDown, legRig, starterRig, towerRig, trackRig } from '../presets';
import type { Trial, TrialParts } from '../presets';
import { jointKey } from '../types';
import { allFinite, run } from './helpers';

// Three ways to right a rig that are tried on the test page. Nothing in the game uses them.

/** The rig of a trial on a flat floor, turned clockwise by so many degrees and come to rest. */
function lying(trial: Trial, degrees: number): { w: World; t: TrialParts } {
  const w = createWorld({ floorY: 0 });
  const t = addTrial(w, trial);
  layDown(w, 0, degrees);
  run(w, 90);
  return { w, t };
}
const broken = (w: World): number => w.bBroken.slice(0, w.nb).reduce((n, b) => n + b, 0);
const rise = (w: World, ticks: number): number => {
  const y = w.jy[w.rigCore[0]!]!;
  let top = 0;
  run(w, ticks, () => { top = Math.max(top, y - w.jy[w.rigCore[0]!]!); });
  return top;
};

describe('laying a rig down', () => {
  it('puts any rig on its side on the ground, in one piece, also before the first tick', () => {
    for (const rig of [starterRig(0, 0, 0), crawlerRig(0, 0, 0), towerRig(0, 0, 0, true)]) {
      const w = createWorld({ floorY: 0 });
      addRig(w, rig);
      layDown(w, 0, 90);
      expect(rigTilt(w, 0)).toBe(-90);
      let low = -Infinity;
      for (let j = 0; j < w.nj; j++) low = Math.max(low, w.jy[j]! + w.jr[j]!);
      expect(low).toBeCloseTo(-0.5, 6);
      run(w, 120);
      expect(broken(w)).toBe(0);
    }
  });
});

describe('side jets', () => {
  it('stand a fallen rig up with the upper jet of the side it lies away from, and do nothing once let go', () => {
    for (const side of [1, -1]) {
      const { w, t } = lying(jetRig(0, 0, 0), 90 * side);
      expect(Math.abs(rigTilt(w, 0))).toBeGreaterThan(60);
      const jet = t.jets[side > 0 ? 2 : 3]!.at;
      expect(setJet(w, 0, jet, true)).toBe(true);
      let ticks = 0;
      while (Math.abs(rigTilt(w, 0)) > 25 && ticks++ < 300) step(w);
      expect(ticks).toBeLessThan(180);
      setJet(w, 0, jet, false);
      run(w, 240);
      expect(Math.abs(rigTilt(w, 0))).toBeLessThan(10);
      expect(broken(w)).toBe(0);
      expect(w.jets).toBe(false);
    }
  });

  it('push with their own strength along a facing that turns with the rig', () => {
    const w = createWorld({ floorY: 90000 });
    const t = addTrial(w, jetRig(0, 0, 0));
    const mass = rigMass(w, 0);
    for (const i of [0, 1]) setJet(w, 0, t.jets[i]!.at, true);
    run(w, 30);
    // Half a second of fall against two jets; how it moves as a whole.
    let vy = 0;
    for (let j = 0; j < w.nj; j++) vy += (w.jm[j]! * w.jvy[j]!) / mass;
    expect(vy).toBeCloseTo((360 * (1 - (2 * JET_PUSH) / mass)) / 2, 0);
    // One alone turns it: the left one clockwise.
    setJet(w, 0, t.jets[1]!.at, false);
    run(w, 30);
    expect(rigTilt(w, 0)).toBeLessThan(-20);
  });

  it('only burn on a thruster that is still there', () => {
    const w = createWorld({ floorY: 0 });
    addRig(w, starterRig(0, 0, -60));
    expect(setJet(w, 0, jointKey(0, -4), true)).toBe(false);
    expect(setJet(w, 0, jointKey(9, 9), true)).toBe(false);
    const v = createWorld({ floorY: 0 });
    const t = addTrial(v, jetRig(0, 0, -60));
    setJet(v, 0, t.jets[0]!.at, true);
    const j = v.rigKeys[0]!.get(t.jets[0]!.at)!;
    v.jPart[j] = -1;
    step(v);
    expect(v.jFlags[j]! & F_JET).toBe(0);
  });
});

describe('tracks', () => {
  const run3 = (tracks: boolean): World => {
    const trial = trackRig(0, 0, 0);
    const { w } = lying(tracks ? trial : { ...trial, tracks: [] }, 0);
    setControls(w, 0, 1, false);
    run(w, 180);
    return w;
  };
  it('are heavier and slower than wheels', () => {
    const track = run3(true);
    const wheels = run3(false);
    const x = (w: World): number => w.jx[w.rigCore[0]!]!;
    expect(rigMass(track, 0)).toBeGreaterThan(rigMass(wheels, 0) + 40);
    expect(x(track)).toBeLessThan(x(wheels) * 0.75);
    expect(x(track)).toBeGreaterThan(200);
    expect(broken(track)).toBe(0);
  });

  it('climb the 35 degree hill without harm, and hardly dip when they stop hard', () => {
    const w = createWorld({ map: 'proving', seed: 7 });
    const trial = trackRig(0, 560, 600);
    addTrial(w, trial);
    layDown(w, 0, 0);
    run(w, 60);
    setControls(w, 0, 1, false);
    let ticks = 0;
    while (w.jx[w.rigCore[0]!]! < 960 && ticks++ < 720) step(w);
    expect(ticks).toBeLessThan(720);
    setControls(w, 0, 0, true);
    let most = 0;
    run(w, 180, () => { most = Math.max(most, Math.abs(rigTilt(w, 0))); });
    expect(most).toBeLessThan(10);
    expect(broken(w)).toBe(0);
  });

  it('only a wheel can become one, once', () => {
    const w = createWorld({ floorY: 0 });
    addRig(w, starterRig(0, 0, -60));
    expect(makeTrack(w, 0, jointKey(0, -4))).toBe(false);
    expect(makeTrack(w, 0, jointKey(4, 3))).toBe(true);
    expect(makeTrack(w, 0, jointKey(4, 3))).toBe(false);
    expect(w.jFlags[w.rigKeys[0]!.get(jointKey(4, 3))!]! & F_TRACK).toBe(F_TRACK);
  });
});

describe('push-off legs', () => {
  const length = (w: World, leg: number): number => {
    const b = w.lBeam[leg]!;
    const dx = w.jx[w.bA[b]!]! - w.jx[w.bB[b]!]!;
    const dy = w.jy[w.bA[b]!]! - w.jy[w.bB[b]!]!;
    return Math.sqrt(dx * dx + dy * dy) / w.lBase[leg]!;
  };
  const all = (w: World, out: boolean): void => { for (let i = 0; i < w.nl; i++) setLeg(w, i, out); };

  it('grow to 1.8 times their length, lift the rig a little off the ground, and pull in again', () => {
    const { w } = lying(legRig(0, 0, 0), 0);
    expect(length(w, 0)).toBeCloseTo(1, 1);
    all(w, true);
    const top = rise(w, 120);
    expect(top).toBeGreaterThan(20);
    expect(top).toBeLessThan(45);
    expect(length(w, 0)).toBeCloseTo(LEG_REACH, 1);
    expect(length(w, 1)).toBeCloseTo(LEG_REACH, 1);
    all(w, false);
    run(w, 240);
    expect(length(w, 0)).toBeCloseTo(1, 1);
    expect(Math.abs(rigTilt(w, 0))).toBeLessThan(5);
    expect(broken(w)).toBe(0);
  });

  it('stand a fallen rig up from either side', () => {
    for (const side of [1, -1]) {
      const { w, t } = lying(legRig(0, 0, 0), 90 * side);
      expect(Math.abs(rigTilt(w, 0))).toBeGreaterThan(45);
      const leg = t.legs[side > 0 ? 1 : 0]!;
      for (const id of leg.ids) setLeg(w, id, true);
      let ticks = 0;
      while (Math.abs(rigTilt(w, 0)) > 25 && ticks++ < 300) step(w);
      expect(ticks).toBeLessThan(180);
      for (const id of leg.ids) setLeg(w, id, false);
      run(w, 300);
      expect(Math.abs(rigTilt(w, 0))).toBeLessThan(15);
      expect(broken(w)).toBe(0);
    }
  });

  it('have limited force: they do not lift a rig that is twenty times too heavy', () => {
    const { w } = lying(legRig(0, 0, 0), 0);
    const core = w.rigCore[0]!;
    w.jm[core] = w.jm[core]! + 6000;
    w.jw[core] = 1 / w.jm[core]!;
    all(w, true);
    expect(rise(w, 120)).toBeLessThan(8);
    expect(length(w, 0)).toBeLessThan(LEG_REACH - 0.1);
  });

  it('topple a tower that stands beside them', () => {
    const w = createWorld({ floorY: 0 });
    const t = addTrial(w, legRig(0, 0, -60));
    addRig(w, towerRig(1, 104, -60, true));
    run(w, 90);
    for (const id of t.legs[1]!.ids) setLeg(w, id, true);
    let most = 0;
    run(w, 240, () => { most = Math.max(most, Math.abs(rigTilt(w, 1))); });
    expect(most).toBeGreaterThan(45);
    expect(allFinite(w)).toBe(true);
  });

  it('can only be a beam that is there, once', () => {
    const w = createWorld({ floorY: 0 });
    addRig(w, starterRig(0, 0, -60));
    expect(addLeg(w, 0, jointKey(2, 2), jointKey(9, 9))).toBe(-1);
    expect(addLeg(w, 0, jointKey(4, 3), jointKey(2, 2))).toBe(0);
    expect(addLeg(w, 0, jointKey(2, 2), jointKey(4, 3))).toBe(-1);
  });
});

describe('all three together', () => {
  const play = (): string => {
    const w = createWorld({ map: 'proving', seed: 7 });
    const rigs = [addTrial(w, jetRig(0, 420, 600)), addTrial(w, trackRig(1, 1000, 460)), addTrial(w, legRig(2, 620, 600))];
    for (const t of rigs) layDown(w, t.index, 0);
    run(w, 600, (i) => {
      for (const t of rigs) setControls(w, t.index, i % 240 < 120 ? 1 : -1, false);
      if (i % 90 === 0) t0(i);
    });
    function t0(i: number): void {
      setJet(w, 0, rigs[0]!.jets[(i / 90) % 4]!.at, i % 180 === 0);
      for (let leg = 0; leg < w.nl; leg++) setLeg(w, leg, i % 180 === 0);
      leanTo(w, 1, i % 180 === 0 ? 0 : null);
    }
    expect(allFinite(w)).toBe(true);
    return hashWorld(w);
  };
  it('give the same world every time', () => {
    expect(play()).toBe(play());
  });

  it('are no parts that a player could buy', () => {
    expect(PARTS.map((p) => p.id)).toEqual(['wheel', 'thruster', 'cannon', 'scatter', 'mortar', 'drill', 'railgun', 'cluster', 'howitzer', 'emp', 'flak', 'dome', 'repair']);
  });
});
