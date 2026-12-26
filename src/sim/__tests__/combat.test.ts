import { describe, expect, it } from 'vitest';
import { ANCHOR, CORE_HIT_MOST, CORE_SHELLS, DIRT, SHELLS, shellIndex } from '../constants';
import { cosDeg, sinDeg } from '../fixed';
import {
  CRADLE_BEAMS, EV, EV_STRIDE, F_DEAD, F_DEBRIS, F_RUBBLE, addRig, createWorld, explodeAt, fire, jointOf, launch, pinJoint,
  rigOutcome, setControls, step,
} from '../physics';
import type { World } from '../physics';
import { RigDraft, bridgeRig, starterRig, stayedTowerRig, towerRig } from '../presets';
import { emptyTerrain, finishTerrain, materialAt, solidAt, surfaceBelow } from '../terrain';
import { jointKey } from '../types';
import type { MaterialId } from '../types';
import { allFinite, countEvents, onFloor, run } from './helpers';

/** A mast on the cradle with one single beam standing on its tip. Index of that beam is returned. */
function mast(mat: MaterialId, pinned: boolean): { w: World; target: number } {
  const d = new RigDraft(0, 0, 0);
  d.beam(-2, -2, 0, -6).beam(2, -2, 0, -6).beam(0, -6, 0, -9, mat);
  const w = createWorld({ floorY: 1000 });
  addRig(w, d.rig);
  if (pinned) for (let j = 0; j < w.nj; j++) pinJoint(w, j);
  return { w, target: w.rigB0[0]! + CRADLE_BEAMS + 2 };
}

function hitsBeam(w: World, target: number, ticks: number): boolean {
  for (let i = 0; i < ticks; i++) {
    step(w);
    for (let e = 0; e < w.nev; e++) {
      const o = e * EV_STRIDE;
      if ((w.events[o] === EV.HIT || w.events[o] === EV.SNAP) && w.events[o + 4] === target) return true;
    }
    if (w.ns === 0) return false;
  }
  return false;
}

describe('shells', () => {
  it('never pass through a single beam, at any speed up to the fastest, from any angle', () => {
    let shots = 0;
    for (const mat of ['timber', 'steel', 'stone', 'plate', 'reactive'] as const) {
      for (const kind of ['rail', 'howitzer', 'cannon', 'pellet', 'mortar']) {
        for (let k = 0; k < 40; k++) {
          const { w, target } = mast(mat, true);
          const sk = shellIndex(kind);
          const row = SHELLS[sk]!;
          const angle = [-20, -10, 0, 10, 20, 35][k % 6]!;
          // Odd distances, so the shell meets the beam at every point of its 50-unit stride.
          const dist = 100 + ((k * 37) % 300) + (k % 7) * 0.613;
          // The beam runs from 60 to 90 above the Core; aim a little inside its ends.
          const aimY = -66 - (k % 5) * 5;
          // Every third shot is a slow one (pellets do not live long enough for that).
          const speed = row.speed * (k % 3 === 0 && kind !== 'pellet' ? 0.37 : 1);
          const time = dist / speed;
          launch(w, sk, -dist * cosDeg(angle), aimY + dist * sinDeg(angle), cosDeg(angle) * speed, -sinDeg(angle) * speed - 0.5 * 360 * row.drop * time, -1, 0);
          shots++;
          expect(hitsBeam(w, target, 150), `${kind} at ${mat}, shot ${k}`).toBe(true);
        }
      }
    }
    expect(shots).toBe(1000);
    expect(SHELLS[shellIndex('rail')]!.speed).toBe(Math.max(...SHELLS.map((s) => s.speed)));
  });

  it('do not pass through a beam that is itself moving fast', () => {
    for (let k = 0; k < 60; k++) {
      const { w, target } = mast('steel', false);
      // The whole rig flies sideways at up to 600 units a second, toward or away from the shell.
      const drift = ((k % 7) - 3) * 200;
      for (let j = 0; j < w.nj; j++) w.jvx[j] = drift;
      const speed = 3000;
      const dist = 400 + k * 3.7;
      // Where the beam will be when the shell arrives.
      const time = dist / (speed - drift);
      launch(w, shellIndex('rail'), -dist, -75 + 0.5 * 360 * time * time, speed, 0, -1, 0);
      expect(hitsBeam(w, target, 30), `drift ${drift}, shot ${k}`).toBe(true);
    }
  });

  it('miss a thin cable some of the time, but not always', () => {
    let hits = 0;
    for (let k = 0; k < 100; k++) {
      const { w, target } = mast('cable', true);
      // Whether a shell misses is drawn from its number: use up a different count of numbers each time.
      for (let i = 0; i < k; i++) w.shLive[launch(w, shellIndex('pellet'), 0, 900, 0, 0, -1, 0)] = 0;
      const time = (200 + k) / 900;
      launch(w, shellIndex('cannon'), -200 - k, -75, 900, -0.5 * 360 * time, -1, 0);
      if (hitsBeam(w, target, 40)) hits++;
    }
    // Cable is hit about one time in three.
    expect(hits).toBeGreaterThan(20);
    expect(hits).toBeLessThan(50);
  });

  it('fly in an arc, drift with the wind, and do not hit the rig that fired them on the way out', () => {
    const shot = (wind: number): { x: number; hurt: number } => {
      const w = createWorld({ floorY: 60, wind });
      const r = addRig(w, towerRig(0, 0, 0, true));
      run(w, 30);
      expect(fire(w, r, jointKey(0, -24), 45, 60)).toBeGreaterThanOrEqual(0);
      let x = 0;
      let hurt = 0;
      run(w, 400, () => {
        for (let e = 0; e < w.nev; e++) {
          const o = e * EV_STRIDE;
          if (w.events[o] === EV.EXPLOSION) x = w.events[o + 1]!;
          if (w.events[o] === EV.HIT) hurt++;
        }
      });
      return { x, hurt };
    };
    const calm = shot(0);
    const blown = shot(60);
    // 540 units a second at 45 degrees from 260 up: about a thousand units of range.
    expect(calm.x).toBeGreaterThan(850);
    expect(calm.x).toBeLessThan(1250);
    expect(blown.x).toBeGreaterThan(calm.x + 100);
    expect(calm.hurt).toBe(0);
  });

  it('each kind leaves its own mark: crater, shaft and chamber, slot, a row of small craters, none', () => {
    const ground = (): World => {
      const t = emptyTerrain(1600, 800);
      // A ridge of dirt 300 wide and 300 high on a floor, with anchor under everything.
      for (let y = 0; y < t.h; y++) {
        for (let x = 0; x < t.w; x++) {
          const ux = x * 2;
          const uy = y * 2;
          if (uy >= 780) t.mat[y * t.w + x] = ANCHOR;
          else if (uy >= 600 || (ux >= 700 && ux < 1000 && uy >= 300)) t.mat[y * t.w + x] = DIRT;
        }
      }
      finishTerrain(t);
      return createWorld({ terrain: t });
    };
    const marks = (kind: string, vx: number, vy: number, fuse = 0): { w: World; shapes: string[]; kinds: number[] } => {
      const w = ground();
      launch(w, shellIndex(kind), 300, 450, vx, vy, -1, fuse);
      const kinds: number[] = [];
      run(w, 300, () => { for (let e = 0; e < w.nev; e++) kinds.push(w.events[e * EV_STRIDE]!); });
      return { w, shapes: w.newCarves.map((c) => c.shape), kinds };
    };
    const cannon = marks('cannon', 600, 0);
    expect(cannon.shapes).toEqual(['blast']);
    expect(cannon.kinds).toContain(EV.EXPLOSION);
    expect(cannon.kinds).toContain(EV.CARVE);
    // The cannon dents the ridge's face where it lands; it does not get far in.
    const dent = cannon.w.newCarves[0]!;
    expect(dent.x).toBeGreaterThan(690);
    expect(dent.x).toBeLessThan(710);
    expect(solidAt(cannon.w.terrain!, dent.x + 8, dent.y)).toBe(false);
    expect(solidAt(cannon.w.terrain!, dent.x + 45, dent.y + 18)).toBe(true);

    const mortar = marks('mortar', 200, -300);
    expect(mortar.shapes).toEqual(['scoop']);

    const drill = marks('drill', 600, 0);
    expect(drill.shapes).toEqual(['bore', 'blast']);
    // The shaft goes in from the face and the chamber is deep inside, where the cannon left solid ground.
    const shaft = drill.w.newCarves[0]!;
    const chamber = drill.w.newCarves[1]!;
    expect(chamber.x).toBeGreaterThan(shaft.x + 55);
    expect(solidAt(drill.w.terrain!, (shaft.x + chamber.x) / 2, (shaft.y + chamber.y) / 2)).toBe(false);
    expect(solidAt(drill.w.terrain!, chamber.x, chamber.y)).toBe(false);
    expect(solidAt(drill.w.terrain!, dent.x + 45, dent.y + 18)).toBe(false);
    expect(chamber.r).toBeGreaterThan(shaft.r * 3);

    const rail = marks('rail', 3000, 0);
    expect(rail.shapes).toEqual(['slot']);
    // A thin slot right through the 300-unit ridge: air all along its line, ground just above and below.
    for (let x = 700; x < 1000; x += 10) expect(solidAt(rail.w.terrain!, x, 450), `slot at ${x}`).toBe(false);
    expect(solidAt(rail.w.terrain!, 850, 436)).toBe(true);
    expect(solidAt(rail.w.terrain!, 850, 464)).toBe(true);

    const cluster = marks('cluster', 300, -200, 30);
    expect(cluster.kinds.filter((k) => k === EV.SPLIT).length).toBe(1);
    expect(cluster.shapes.length).toBe(6);
    // The six small craters are spread out (here up the face of the ridge).
    const xs = cluster.w.newCarves.map((c) => c.x).sort((a, b) => a - b);
    const ys = cluster.w.newCarves.map((c) => c.y).sort((a, b) => a - b);
    expect(xs[5]! - xs[0]! + ys[5]! - ys[0]!).toBeGreaterThan(40);

    const emp = marks('emp', 600, 0);
    expect(emp.shapes).toEqual([]);
    expect(emp.kinds).toContain(EV.EMP);

    const w = ground();
    const r = addRig(w, new RigDraft(0, 300, 560).beam(-2, -2, 0, -4).beam(2, -2, 0, -4).part(0, -4, 'scatter', 0).rig);
    run(w, 30);
    fire(w, r, jointKey(0, -4), 20, 100);
    expect(w.ns).toBe(7);
  });
});

describe('recoil', () => {
  const kick = (w: World, brace: boolean): { fell: boolean; lean: number } => {
    run(w, 240);
    const top = jointOf(w, 0, jointKey(0, -24));
    const x = w.jx[top]!;
    const y = w.jy[top]!;
    setControls(w, 0, 0, brace);
    expect(fire(w, 0, jointKey(0, -24), 0, 100)).toBeGreaterThanOrEqual(0);
    let lean = 0;
    run(w, 600, () => { lean = Math.max(lean, Math.abs(w.jx[top]! - x)); });
    return { fell: w.jy[top]! > y + 150, lean };
  };

  it('of a railgun topples a tower that has no stays, and not the same tower with stays', () => {
    const plain = kick(onFloor(towerRig(0, 0, 0, true, 10, 'steel', 'railgun')), false);
    const stayed = kick(onFloor(stayedTowerRig(0, 0, 0)), false);
    expect(plain.fell).toBe(true);
    expect(stayed.fell).toBe(false);
    expect(stayed.lean).toBeLessThan(20);
  });

  it('is taken by a rig that has braced', () => {
    const braced = kick(onFloor(towerRig(0, 0, 0, true, 10, 'steel', 'railgun')), true);
    expect(braced.fell).toBe(false);
  });

  it('of a cannon only rocks a timber tower', () => {
    const tower = kick(onFloor(towerRig(0, 0, 0, true)), false);
    expect(tower.fell).toBe(false);
    expect(tower.lean).toBeGreaterThan(0.5);
    expect(tower.lean).toBeLessThan(15);
  });
});

describe('explosions', () => {
  it('damage and push by distance', () => {
    const w = onFloor(towerRig(0, 0, 0, true));
    run(w, 120);
    const b0 = w.rigB0[0]! + CRADLE_BEAMS;
    // Beside the third storey, on the right.
    const y = w.jy[jointOf(w, 0, jointKey(2, -8))]!;
    explodeAt(w, 32, y, shellIndex('cannon'), -1);
    const near = w.bWear[b0 + 4 * 3 + 1]!;
    const far = w.bWear[b0 + 4 * 3]!;
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    // The top storeys, out of its reach, are untouched.
    expect(w.bWear[b0 + 4 * 8]).toBe(0);
    // Joints were thrown away from the blast: the right column to the left.
    expect(w.jvx[jointOf(w, 0, jointKey(2, -8))]!).toBeLessThan(-20);
    run(w, 300);
    expect(allFinite(w)).toBe(true);
  });

  it('are soaked up by armour in the way; reactive plate swallows one whole, once', () => {
    const coreAfter = (wall: MaterialId | null, blasts = 1): number => {
      const d = new RigDraft(0, 0, 0);
      // A wall four units to the right of the cradle, taller than the cradle.
      if (wall) d.beam(2, -2, 4, -4, 'steel').beam(2, 2, 4, 4, 'steel').beam(4, -4, 4, 0, wall).beam(4, 0, 4, 4, wall).beam(2, 0, 4, 0, 'steel');
      const w = createWorld({ floorY: 1000 });
      addRig(w, d.rig);
      for (let j = 0; j < w.nj; j++) pinJoint(w, j);
      for (let i = 0; i < blasts; i++) explodeAt(w, 62, 3, shellIndex('cannon'), -1);
      return 1 - w.rigHp[0]!;
    };
    const open = coreAfter(null);
    const timber = coreAfter('timber');
    const plate = coreAfter('plate');
    const reactive = coreAfter('reactive');
    expect(open).toBeGreaterThan(0.1 * CORE_SHELLS);
    expect(open).toBeLessThan(CORE_HIT_MOST);
    expect(timber).toBeLessThan(open);
    expect(plate).toBeLessThan(timber * 0.8);
    expect(reactive).toBe(0);
    // The second blast finds the reactive plate used up.
    expect(coreAfter('reactive', 2)).toBeGreaterThan(0.02 * CORE_SHELLS);
  });

  it('reach a rig that was only just set down, far from the middle of the world', () => {
    const w = createWorld({ floorY: 5000 });
    addRig(w, starterRig(0, 3000, 4000));
    explodeAt(w, 3000, 3960, shellIndex('howitzer'), -1);
    expect(w.rigHp[0]!).toBeLessThan(0.95);
    const far = createWorld({ floorY: 5000 });
    addRig(far, starterRig(0, 3000, 4000));
    launch(far, shellIndex('cannon'), 2700, 4000, 900, 0, -1, 0);
    let hits = 0;
    run(far, 40, () => { hits += countEvents(far, EV.HIT) + countEvents(far, EV.CORE_HIT); });
    expect(hits).toBeGreaterThan(0);
  });

  it('hurt a Core less the more it has lost, but always, and a Core at nothing is lost', () => {
    const hit = (blasts: number, core = 1): World => {
      const rig = { ...starterRig(0, 0, 0), core };
      const w = createWorld({ floorY: 1000 });
      addRig(w, rig);
      for (let j = 0; j < w.nj; j++) pinJoint(w, j);
      for (let i = 0; i < blasts; i++) explodeAt(w, 0, -40, shellIndex('howitzer'), 3);
      return w;
    };
    const first = 1 - hit(1).rigHp[0]!;
    expect(first).toBeGreaterThan(0.1);
    let last = first;
    for (let n = 2; ; n++) {
      const w = hit(n), lost = hit(n - 1).rigHp[0]! - w.rigHp[0]!;
      if (w.rigAlive[0] === 0) break;
      expect(lost).toBeLessThan(last);
      expect(lost).toBeGreaterThan(0.01);
      last = lost;
      expect(n).toBeLessThan(60);
    }
    // The first hits hurt; with a quarter lost they do clearly less, and with three quarters lost still something.
    const at = (lost: number): number => {
      const w = createWorld({ floorY: 1000 });
      addRig(w, starterRig(0, 0, 0));
      for (let j = 0; j < w.nj; j++) pinJoint(w, j);
      w.rigHp[0] = 1 - lost;
      explodeAt(w, 0, -40, shellIndex('howitzer'), 3);
      return (1 - lost - w.rigHp[0]!) / first;
    };
    expect(at(0)).toBeCloseTo(1, 6);
    expect(at(0.25)).toBeLessThan(0.45);
    expect(at(0.5)).toBeLessThan(at(0.25) * 0.75);
    expect(at(0.75)).toBeGreaterThan(0.1);
    // What it lost in earlier battles does not count.
    expect(0.6 - hit(1, 0.6).rigHp[0]!).toBeCloseTo(first, 6);
    const dead = hit(60);
    expect(dead.rigAlive[0]).toBe(0);
    expect(dead.rigHp[0]).toBe(0);
    expect(rigOutcome(dead, 0, starterRig(0, 0, 0)).alive).toBe(false);
  });
});

describe('debris', () => {
  it('what is cut off from the Core goes on falling, hurts what it lands on, and is not kept', () => {
    const rig = towerRig(0, 0, 0, true);
    const w = onFloor(rig);
    run(w, 120);
    const b0 = w.rigB0[0]! + CRADLE_BEAMS;
    // Cut the fourth storey right through: both legs and the diagonal (see towerRig for the order).
    for (const k of [0, 1, 3]) w.bWear[b0 + 4 * 3 + k] = 0.99;
    const y = w.jy[jointOf(w, 0, jointKey(0, -24))]!;
    explodeAt(w, 0, w.jy[jointOf(w, 0, jointKey(2, -8))]! - 10, shellIndex('cannon'), -1);
    const top = jointOf(w, 0, jointKey(0, -24));
    expect(w.jFlags[top]! & F_DEBRIS).toBe(F_DEBRIS);
    expect(w.jFlags[jointOf(w, 0, jointKey(2, -4))]! & F_DEBRIS).toBe(0);
    let knocks = 0;
    let snaps = 0;
    run(w, 300, () => {
      for (let e = 0; e < w.nev; e++) {
        const o = e * EV_STRIDE;
        if (w.events[o] === EV.HIT && w.events[o + 7] === 1) knocks++;
        if (w.events[o] === EV.SNAP) snaps++;
      }
    });
    // The top came down (it is still being simulated) and struck the stump: it may well stay lying on it.
    expect(w.jy[top]!).toBeGreaterThan(y + 10);
    expect(knocks).toBeGreaterThan(0);
    const left = rigOutcome(w, 0, rig);
    expect(left.alive).toBe(true);
    expect(left.beams.length).toBeLessThan(rig.beams.length - 20);
    expect(left.beams.length).toBeGreaterThan(4);
    expect(left.parts.length).toBe(0);
    for (const beam of left.beams) expect(Math.floor(beam.b / 256) - 128).toBeGreaterThanOrEqual(-10);
    expect(allFinite(w)).toBe(true);
    expect(snaps).toBeGreaterThanOrEqual(0);
  });

  it('a Core whose cradle is shot away comes out, and its rig is then all debris', () => {
    const rig = starterRig(0, 0, 0);
    const w = onFloor(rig);
    run(w, 60);
    const b0 = w.rigB0[0]!;
    let out = 0;
    // Seven of the eight spokes are cut; the last one alone does not hold a Core.
    for (let b = b0 + 8; b < b0 + 15; b++) w.bWear[b] = 0.999;
    explodeAt(w, 0, w.jy[w.rigCore[0]!]!, shellIndex('bomblet'), -1);
    // What happened between ticks is reported with the next tick.
    run(w, 60, () => { out += countEvents(w, EV.CORE_OUT); });
    expect(out).toBe(1);
    expect(w.rigOut[0]).toBe(1);
    expect(w.rigAlive[0]).toBe(1);
    const left = rigOutcome(w, 0, rig);
    expect(left.coreOut).toBe(true);
    expect(left.beams.length).toBe(0);
    for (let j = w.rigJ0[0]! + 1; j < w.rigJ1[0]!; j++) {
      if ((w.jFlags[j]! & F_DEAD) === 0) expect(w.jFlags[j]! & F_DEBRIS).toBe(F_DEBRIS);
    }
  });
});

describe('rig against rig', () => {
  const drop = (height: number): { w: World; knocks: number; wear: number } => {
    // A bridge rig stands on its two legs; a starter rig is dropped on the middle of its deck.
    const w = createWorld({ floorY: 62.5 });
    addRig(w, bridgeRig(0, 0, 0));
    addRig(w, starterRig(1, 60, -89 - height));
    let knocks = 0;
    run(w, 420, () => {
      for (let e = 0; e < w.nev; e++) if (w.events[e * EV_STRIDE] === EV.HIT && w.events[e * EV_STRIDE + 7] === 1) knocks++;
    });
    let wear = 0;
    for (let b = 0; b < w.nb; b++) wear += w.bWear[b]!;
    return { w, knocks, wear };
  };

  it('one rig dropped on another lands on it and stays on top: nothing passes through', () => {
    const { w, knocks } = drop(60);
    const lower = w.rigCore[0]!;
    const upper = w.rigCore[1]!;
    expect(knocks).toBeGreaterThan(0);
    // The starter's Core is still above the deck (50 above the bridge's own Core), not down among
    // the beams or on the floor.
    expect(w.jy[upper]!).toBeLessThan(w.jy[lower]! - 70);
    expect(Math.abs(w.jx[upper]! - 60)).toBeLessThan(60);
    expect(allFinite(w)).toBe(true);
    // And both come to rest.
    expect(w.bodyMoved[w.jBody[upper]!]!).toBeLessThan(3);
  });

  it('the faster they meet, the more damage', () => {
    const soft = drop(10);
    const hard = drop(300);
    expect(hard.wear).toBeGreaterThan(soft.wear + 0.3);
    expect(soft.wear).toBeLessThan(0.3);
  });
});

describe('ground that comes loose', () => {
  it('crumbles into stones that fall, and takes a rig standing on it down with it', () => {
    const t = emptyTerrain(800, 700);
    for (let y = 0; y < t.h; y++) {
      for (let x = 0; x < t.w; x++) {
        const ux = x * 2;
        const uy = y * 2;
        if (uy >= 680) t.mat[y * t.w + x] = ANCHOR;
        else if (uy >= 600) t.mat[y * t.w + x] = DIRT;
        // A slab in the air, held only by an anchor at its left end.
        else if (uy >= 300 && uy < 330 && ux >= 100 && ux < 500) t.mat[y * t.w + x] = ux < 130 ? ANCHOR : DIRT;
      }
    }
    finishTerrain(t);
    const w = createWorld({ terrain: t });
    const r = addRig(w, starterRig(0, 400, 300 - 39));
    const core = w.rigCore[r]!;
    run(w, 90);
    expect(w.jy[core]!).toBeLessThan(270);
    // Cut the slab near its anchor.
    explodeAt(w, 190, 312, shellIndex('mortar'), -1);
    expect(countEvents(w, EV.GROUND_FALL)).toBe(1);
    expect(materialAt(t, 400, 315)).toBe(0);
    expect(materialAt(t, 110, 315)).toBe(ANCHOR);
    let stones = 0;
    for (let j = 0; j < w.nj; j++) if ((w.jFlags[j]! & (F_RUBBLE | F_DEAD)) === F_RUBBLE) stones++;
    expect(stones).toBeGreaterThan(3);
    run(w, 400);
    // The rig fell to the floor below, and the stones are gone once they have come to rest.
    expect(w.jy[core]!).toBeGreaterThan(500);
    expect(w.jy[core]!).toBeLessThan(surfaceBelow(t, w.jx[core]!, 400));
    stones = 0;
    for (let j = 0; j < w.nj; j++) if ((w.jFlags[j]! & (F_RUBBLE | F_DEAD)) === F_RUBBLE) stones++;
    expect(stones).toBe(0);
    expect(allFinite(w)).toBe(true);
  });
});
