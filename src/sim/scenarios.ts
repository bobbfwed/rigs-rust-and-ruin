// A fixed battle used to check that every engine computes the same thing, and to measure cost:
// eight large rigs on the largest map that drive, hop, brace, shoot every kind of shell at each
// other and get blasted. It is a script, not a game: nothing here is a rule.

import { PARTS, SHELLS, shellIndex } from './constants';
import { cosDeg, makeRng, rngRange, sinDeg } from './fixed';
import { mapById } from './maps';
import { F_DEAD, F_DEBRIS, addRig, createWorld, eject, explodeAt, fire, hashWorld, holdLevel, hop, launch, levelOnce, setControls, step } from './physics';
import type { World } from './physics';
import { bigRig, refit } from './presets';
import { surfaceBelow } from './terrain';
import { jointKey } from './types';
import type { GearId, PartId, Rig } from './types';

export interface Battle {
  world: World;
  rigs: Rig[];
  /** Runs the script for one tick, then steps the world. */
  tick: () => void;
}

const WHEELS: readonly PartId[] = ['wheel', 'bigwheel', 'track', 'giantwheel'];
const GEAR: readonly GearId[] = ['gyro', 'jets', 'legs'];
/** With a beam from wheel to wheel on both sides: where they are tracks, that is a belt. */
const belted = (rig: Rig): Rig => ({ ...rig, beams: [...rig.beams, { a: jointKey(1, 3), b: jointKey(5, 3), mat: 'steel', wear: 0 }, { a: jointKey(-5, 3), b: jointKey(-1, 3), mat: 'steel', wear: 0 }] });
/** A big rig with another kind of wheels, gear and tuning for every seat. */
const mixed = (seat: number, x: number, y: number): Rig => refit(belted(bigRig(seat, x, y)), { wheels: WHEELS[seat % 4]!, gear: GEAR[seat % 3]!, engine: seat % 4, tread: (seat >> 1) % 4 });

/** Sets up the battle. `make` builds the rig for a seat at a place; by default a rig of about 200 beams. */
export function battle(mapId = 'gorge', seed = 20261222, make: (seat: number, x: number, y: number) => Rig = mixed): Battle {
  const map = mapById(mapId);
  const world = createWorld({ map, seed, wind: 40 });
  const t = world.terrain!;
  const rigs: Rig[] = [];
  for (let seat = 0; seat < 8; seat++) {
    const x = map.starts[seat * 2]!;
    const ground = surfaceBelow(t, x, map.starts[seat * 2 + 1]!);
    const rig = make(seat, x, Math.round(ground) - 39);
    rigs.push(rig);
    addRig(world, rig);
  }
  const rng = makeRng(seed ^ 0x2545f491);
  const special = ['howitzer', 'drill', 'rail', 'cluster', 'emp', 'mortar'];
  const tick = (): void => {
    const now = world.tick;
    for (let r = 0; r < world.nr; r++) {
      const phase = (Math.floor(now / 90) + r) % 4;
      setControls(world, r, phase === 0 ? 1 : phase === 2 ? -1 : 0, phase === 3);
      // Every weapon of a rig fires in turn, roughly toward the middle of the map.
      if (now > 30 && (now + r * 7) % 45 === 0) {
        const parts = rigs[r]!.parts.filter((p) => PARTS.find((row) => row.id === p.kind)?.shell !== undefined);
        if (parts.length > 0) {
          const part = parts[Math.floor(now / 45) % parts.length]!;
          const core = world.rigCore[r]!;
          const toRight = world.jx[core]! < map.w / 2;
          const up = rngRange(rng, 5, 70);
          fire(world, r, part.at, toRight ? up : 180 - up, rngRange(rng, 35, 100), 0);
        }
      }
      if (now > 60 && (now + r * 70) % 310 === 0) levelOnce(world, r);
      holdLevel(world, r, (now + r * 70) % 500 < 200);
      if (now > 60 && (now + r * 150) % 600 === 0) hop(world, r, rngRange(rng, 50, 130), rngRange(rng, 50, 100));
    }
    // Now and then one of the heavier shells flies from one rig toward the next.
    if (now > 40 && now % 53 === 0) {
      const from = Math.floor(now / 53) % world.nr;
      const to = (from + 1 + (Math.floor(now / 53) % 3)) % world.nr;
      const a = world.rigCore[from]!;
      const b = world.rigCore[to]!;
      const kind = shellIndex(special[Math.floor(now / 53) % special.length]!);
      const row = SHELLS[kind]!;
      const dir = world.jx[b]! >= world.jx[a]! ? 1 : -1;
      const up = row.id === 'rail' ? rngRange(rng, -8, 8) : rngRange(rng, 25, 60);
      const angle = dir > 0 ? up : 180 - up;
      const speed = row.speed * (rngRange(rng, 60, 100) / 100);
      launch(world, kind, world.jx[a]!, world.jy[a]! - 190, cosDeg(angle) * speed, -sinDeg(angle) * speed, from, row.split > 0 ? rngRange(rng, 40, 90) : 0);
    }
    // And a few blasts right at a rig, so there is always debris, whatever the aim was.
    if (now > 100 && now % 170 === 0) {
      const r = Math.floor(now / 170) % world.nr;
      const core = world.rigCore[r]!;
      const kinds = ['mortar', 'cannon', 'howitzer'];
      explodeAt(world, world.jx[core]! + rngRange(rng, -70, 70), world.jy[core]! - rngRange(rng, -30, 150), shellIndex(kinds[r % 3]!), (r + 1) % world.nr);
    }
    // One Core is thrown out half way through: its whole rig is debris from then on, and the Core a loose ball.
    if (now === 600) for (let r = world.nr - 1; r >= 0; r--) if (eject(world, r, 70)) break;
    step(world);
  };
  return { world, rigs, tick };
}

export interface BattleResult {
  hash: string;
  ticks: number;
  beams: number;
  broken: number;
  debrisJoints: number;
  carves: number;
  coresLeft: number;
  /** False if any position or speed is not a finite number. */
  finite: boolean;
}

export function summary(world: World): BattleResult {
  let broken = 0;
  for (let b = 0; b < world.nb; b++) if (world.bBroken[b] !== 0) broken++;
  let debris = 0;
  let finite = true;
  for (let j = 0; j < world.nj; j++) {
    const f = world.jFlags[j]!;
    if ((f & F_DEAD) !== 0) continue;
    if ((f & F_DEBRIS) !== 0) debris++;
    const sum = world.jx[j]! + world.jy[j]! + world.jvx[j]! + world.jvy[j]!;
    if (!(sum - sum === 0)) finite = false;
  }
  let cores = 0;
  for (let r = 0; r < world.nr; r++) if (world.rigAlive[r] !== 0) cores++;
  return { hash: hashWorld(world), ticks: world.tick, beams: world.nb, broken, debrisJoints: debris, carves: world.newCarves.length, coresLeft: cores, finite };
}

/** The whole fixed battle: 1,200 ticks. The hash must be the same wherever it runs. */
export function runBattle(ticks = 1200): BattleResult {
  const b = battle();
  for (let i = 0; i < ticks; i++) b.tick();
  return summary(b.world);
}
