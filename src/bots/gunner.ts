// Aiming and firing: for every weapon whom to shoot at and where to hit them, the flight that gets there past the ground,
// and a volley each time it is loaded, from wherever the rig will be at that moment.

import {
  COMBAT_TICKS, Draft, GRID, PARTS, SHELLS, WHEEL_SPEED, gravityOf, groundOf, inArc, jointX, jointY, partIndex, shellIndex, shellPath, turnBetween, wholeAngle,
} from '../sim/index';
import type { BuildOp, MatchState, Order, Part, PartId, Rig } from '../sim/index';
import { atan2Deg, cosDeg, rngFloat, rngRange, sinDeg } from '../sim/fixed';
import type { Rng } from '../sim/fixed';
import { rayGround } from '../sim/terrain';
import { isGun, restFacing } from './builder';
import { floorsOf, nodeUnder } from '../route/ways';

export interface Foe {
  seat: number;
  x: number;
  y: number;
  /** The round it was last seen in, and whether it is seen at this moment. */
  round: number;
  now: boolean;
  /** From here on only of a rig that is seen; otherwise the starting rig is assumed. */
  core: number;
  low: number;
  top: number;
  half: number;
  armed: number;
  /** Thickness of the ground it stands on, and whether that ends beside it. */
  thick: number;
  edge: number;
  /** Its beams around the Core, x1 y1 x2 y2 each, measured from the Core. Empty if it is not seen. */
  frame: number[];
}

export interface Aimer {
  /** Largest error of an aim: degrees, and hundredths of the power. */
  angle: number;
  power: number;
  /** Share of the loaded weapons that it remembers to fire. */
  fires: number;
  /** Picks the weapon's best use: under towers, behind walls, EMP first, ground from under feet. */
  clever: boolean;
  /** Expects others to move. */
  leads: number;
  /** How many shells it follows through the air while it thinks: this is what planning costs. */
  tries: number;
}

export interface Pose { x: number; y: number; tilt: number; air: boolean }

interface Shot {
  angle: number;
  power: number;
  /** Ticks until it is nearest to the target, and how near that is. */
  ticks: number;
  miss: number;
  /** How far from the muzzle it goes off. */
  way: number;
  /** What the Core may lose by it, in points, if the foe stands where it stood. */
  harm: number;
  /** Somebody of the own team is in the way, or would get some of it. */
  mate: boolean;
}

/** Whether a flight comes near somebody, or goes off beside them. */
export function meets(points: readonly number[], who: readonly Foe[], blast: number, berth = 25): boolean {
  for (const m of who) {
    const wide = Math.max(m.half, m.top * 0.6) + berth;
    for (let i = 4; i < points.length; i += 2) {
      const dx = points[i]! - m.x, dy = points[i + 1]! - m.y;
      const r = i >= points.length - 2 ? wide + blast : wide;
      if (dx * dx + dy * dy < r * r) return true;
    }
  }
  return false;
}

export function* volley(
  state: MatchState, rig: Rig, draft: Draft, ops: BuildOp[], foes: readonly Foe[], mates: readonly Foe[], pose: (t: number) => Pose, still: number, skill: Aimer, rng: Rng,
): Generator<void, Order[]> {
  const orders: Order[] = [];
  if (foes.length === 0) return orders;
  const ground = groundOf(state);
  const floors = floorsOf(ground);
  const pull = gravityOf(state);
  let tries = skill.tries;
  // Nobody knows where their mates will drive in the coming battle, so they get a wide berth.
  const BERTH = 130;

  /** A look through the frame of a foe: where a shell on this path goes off, and what the Core gets of that. */
  const harmOf = (points: readonly number[], shell: number, foe: Foe, dx: number, dy: number): number => {
    const s = SHELLS[shell]!;
    if (foe.frame.length === 0) return 0;
    const cx = foe.x + dx;
    const cy = foe.y + dy;
    let left = s.pierce;
    let x = points[points.length - 2]! - cx;
    let y = points[points.length - 1]! - cy;
    walk: for (let i = 2; i < points.length; i += 2) {
      const ax = points[i - 2]! - cx, ay = points[i - 1]! - cy;
      if (ax * ax + ay * ay > 260 * 260) continue;
      const ex = points[i]! - cx - ax, ey = points[i + 1]! - cy - ay;
      // The beams it crosses in this tick, nearest first.
      const at: number[] = [];
      for (let k = 0; k < foe.frame.length; k += 4) {
        const bx = foe.frame[k]!, by = foe.frame[k + 1]!;
        const fx = foe.frame[k + 2]! - bx, fy = foe.frame[k + 3]! - by;
        const det = ex * fy - ey * fx;
        if (det === 0) continue;
        const u = ((bx - ax) * fy - (by - ay) * fx) / det;
        const v = ((bx - ax) * ey - (by - ay) * ex) / det;
        if (u >= 0 && u < 1 && v >= 0 && v <= 1) at.push(u);
      }
      at.sort((p, q) => p - q);
      for (const u of at) {
        x = ax + ex * u;
        y = ay + ey * u;
        if (left-- <= 0) break walk;
        // It has come through to the Core itself.
        if (x * x + y * y < 23 * 23) return s.hit + s.blastHit;
      }
      x = points[points.length - 2]! - cx;
      y = points[points.length - 1]! - cy;
    }
    const d = Math.sqrt(x * x + y * y);
    return d < s.blastR ? s.blastHit * (1 - d / s.blastR) : 0;
  };

  /** Follows one shell and notes how near it gets to a point. */
  const fly = (kind: number, muzzle: number, x: number, y: number, tx: number, ty: number, angle: number, power: number, foe: Foe, dx: number, dy: number): Shot => {
    tries--;
    const p = shellPath(ground, state.wind, pull, kind, x + cosDeg(angle) * muzzle, y - sinDeg(angle) * muzzle, angle, power).points;
    let miss = Infinity;
    let at = 0;
    // (Between two ticks a fast shell is far from both: the distance is that to the line.)
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2]!, ay = p[i - 1]!;
      const ex = p[i]! - ax, ey = p[i + 1]! - ay;
      const l2 = ex * ex + ey * ey;
      const f = l2 > 0 ? Math.max(0, Math.min(1, ((tx - ax) * ex + (ty - ay) * ey) / l2)) : 0;
      const dx = ax + ex * f - tx, dy = ay + ey * f - ty;
      const d = dx * dx + dy * dy;
      if (d < miss) { miss = d; at = i / 2; }
    }
    miss = Math.sqrt(miss);
    const ex = p[p.length - 2]! - x;
    const ey = p[p.length - 1]! - y;
    return { angle, power, ticks: at, miss, way: Math.sqrt(ex * ex + ey * ey), harm: skill.clever ? harmOf(p, kind, foe, dx, dy) : 0, mate: meets(p, mates, SHELLS[kind]!.blastR, BERTH) };
  };

  /** The flights that would reach a point if there were no ground, tried out one by one. */
  const solve = (kind: PartId, x: number, y: number, rest: number, tilt: number, tx: number, ty: number, near: Shot | null, foe: Foe, driftX: number, driftY: number): Shot | null => {
    const row = PARTS[partIndex(kind)]!;
    // The plan is checked against the rig as it was built, the battle turns the weapon with the rig: both must hold.
    const facing = wholeAngle(rest + tilt / 2);
    const arc = Math.max(4, Math.floor(row.arc - Math.abs(tilt) / 2) - 1);
    const shell = shellIndex(row.shell!);
    const s = SHELLS[shell]!;
    const muzzle = row.r + 3;
    const dx = tx - x;
    const dy = ty - y;
    let best: Shot | null = null;
    let bestScore = Infinity;
    const consider = (angle: number, power: number): void => {
      const shot = fly(shell, muzzle, x, y, tx, ty, angle, power, foe, driftX, driftY);
      const score = shot.miss + shot.ticks * 0.12 - shot.harm * 6 + (shot.way < s.blastR + 70 && s.blastR > 0 ? 800 : 0) + (shot.mate ? 1500 : 0);
      if (score < bestScore) { bestScore = score; best = shot; }
    };
    if (s.drop < 0.1) {
      consider(inArc(atan2Deg(-dy, dx), facing, arc), 100);
      return best;
    }
    const ax = state.wind * s.drift;
    const ay = pull * s.drop;
    const powerAt = (angle: number): number => {
      const ux = cosDeg(angle);
      const uy = -sinDeg(angle);
      const mx = dx - ux * muzzle;
      const my = dy - uy * muzzle;
      const t2 = (2 * (mx * uy - my * ux)) / (ax * uy - ay * ux);
      if (!(t2 > 0)) return -1;
      const time = Math.sqrt(t2);
      if (time * 60 > s.life) return -1;
      return ((((mx - (ax * t2) / 2) * ux + (my - (ay * t2) / 2) * uy) / time) / s.speed) * 100;
    };
    const attempt = (angle: number): void => {
      const p = powerAt(angle);
      if (p >= 8 && p <= 100.5) consider(angle, Math.min(100, Math.round(p)));
    };
    if (near) {
      for (const d of [0, 2, -2]) if (Math.abs(turnBetween(facing, near.angle + d)) <= arc) attempt(wholeAngle(near.angle + d));
      if (best && (best as Shot).miss < 40) return best;
    }
    if (tries <= 0) return best;
    // From flat to steep, coarse steps first.
    const side = cosDeg(facing) >= 0 ? 1 : -1;
    for (const step of [0, 8]) {
      for (let turn = -arc; turn <= arc; turn += 16) if (turn + step <= arc) attempt(wholeAngle(facing + side * (turn + step)));
      if (best && (best as Shot).miss < 25 && !skill.clever) break;
    }
    if (best && (best as Shot).miss < 200) for (const d of [-4, 4]) if (Math.abs(turnBetween(facing, (best as Shot).angle + d)) <= arc) attempt(wholeAngle((best as Shot).angle + d));
    return best;
  };

  const guns = rig.parts.filter((p) => isGun(p.kind) && p.wear < 1);
  /** Where a weapon is when the rig lies like this. */
  const muzzleAt = (g: Part, p: Pose): [number, number] => {
    const gx = jointX(g.at) * GRID;
    const gy = jointY(g.at) * GRID;
    const c = cosDeg(p.tilt);
    const s = sinDeg(p.tilt);
    return [p.x + gx * c + gy * s, p.y - gx * s + gy * c + 1];
  };

  /** What the weapon aims at on a foe: the Core, or the ground under it. */
  const spot = (kind: PartId, foe: Foe, lowly: boolean): [number, number] => {
    if (!skill.clever) return [foe.x, foe.y - 4];
    // Digs into the ground below a tower, or below somebody on a thin ledge or an edge.
    if (kind === 'drill' && (foe.top > 130 || foe.thick < 160)) return [foe.x, foe.y + foe.low + 4];
    if (lowly && foe.edge !== 0 && (kind === 'mortar' || kind === 'howitzer')) return [foe.x + foe.edge * foe.half * 0.8, foe.y + foe.low + 2];
    if (kind === 'howitzer') return [foe.x, foe.y + foe.low * 0.5];
    return [foe.x, foe.y];
  };

  /** Where somebody will be a while into the battle: nobody knows, but whoever stands in the ruin will leave it. */
  const drift = (foe: Foe, t: number, guess: number): [number, number] => {
    if (skill.leads <= 0 || t < 70) return [0, 0];
    const n = state.ruin.next;
    const time = Math.min(t - 40, 420) / 60;
    let dx = 0;
    if (foe.x < n.left + 60) dx = Math.min(n.left + 160 - foe.x, time * WHEEL_SPEED * 0.8);
    else if (foe.x > n.right - 60) dx = Math.max(n.right - 160 - foe.x, -time * WHEEL_SPEED * 0.8);
    else dx = guess * Math.min(1, time / 2.5);
    if (Math.abs(dx) < 20) return [0, 0];
    const node = nodeUnder(floors, foe.x + dx, foe.y + foe.low - 90);
    if (node < 0 || Math.abs(floors.y[node]! - foe.y - foe.low) > 160) return [0, 0];
    return [dx, floors.y[node]! - foe.low - foe.y];
  };

  const first = foes[0]!;
  const empFirst = skill.clever && guns.some((g) => g.kind === 'emp') && first.armed > 1;
  // Weapons of a kind stand close together: what one found out helps the next.
  const found = new Map<string, Shot>();
  const order = [...guns].sort((a, b) => Number(b.kind === 'emp') - Number(a.kind === 'emp') || Math.abs(jointX(a.at)) - Math.abs(jointX(b.at)) || a.at - b.at);
  for (const gun of order) {
    const row = PARTS[partIndex(gun.kind)]!;
    const s = SHELLS[shellIndex(row.shell!)]!;
    const heavy = s.mass * s.speed * s.recoil > 4000;
    let t = gun.kind === 'emp' ? 8 : rngRange(rng, 10, 45) + (empFirst ? 50 : 0);
    if (heavy && still < 700) t = Math.max(t, still + 10);
    // One hand is never quite steady: an error that stays for the battle, and one for each shot.
    const shake = (): number => rngFloat(rng) + rngFloat(rng) - 1;
    const offA = shake() * skill.angle;
    const offP = shake() * skill.power;

    // Whom it can hit best from where the rig will stand.
    const from = pose(Math.max(t, still));
    const [gx, gy] = muzzleAt(gun, from);
    let target: Foe | null = null;
    let facing = gun.facing;
    let shot: Shot | null = null;
    let bestScore = Infinity;
    for (const foe of foes) {
      if (gun.kind === 'emp' && (!foe.now || foe.armed === 0)) continue;
      const [tx, ty] = spot(gun.kind, foe, true);
      const far = Math.sqrt((tx - gx) * (tx - gx) + (ty - gy) * (ty - gy));
      if (gun.kind === 'scatter' && far > (s.speed * s.life * 0.9) / 60) continue;
      const side: 1 | -1 = tx >= gx ? 1 : -1;
      const straight = atan2Deg(gy - ty, tx - gx);
      let face = restFacing(gun.kind, side);
      if (gun.kind === 'railgun') face = straight;
      else if (gun.kind !== 'mortar') {
        // Up above the line to the target, so that both the flat and the high way are open.
        const lift = turnBetween(0, side > 0 ? straight : 180 - straight) + 32;
        const up = Math.max(-20, Math.min(70, lift));
        face = side > 0 ? wholeAngle(up) : wholeAngle(180 - up);
      }
      const key = `${gun.kind}:${foe.seat}`;
      const got = solve(gun.kind, gx, gy, face, from.tilt, tx, ty, found.get(key) ?? null, foe, 0, 0);
      if (!got) continue;
      if (got.miss < 60) found.set(key, got);
      // A clean hit, on somebody seen, near, whose Core is nearly gone; a big shell also digs its way.
      const reach = Math.max(0, got.miss - s.blastR * 0.5);
      let score = (got.mate ? 2000 : 0) + Math.min(reach, 400) + foe.core * 60 + (foe.now ? 0 : 130) + far * 0.05 - got.harm * 4;
      if (skill.clever) {
        if (gun.kind === 'drill' && foe.top > 130) score -= 60;
        if (gun.kind === 'mortar' && foe.edge !== 0) score -= 30;
      }
      if (score < bestScore) { bestScore = score; target = foe; facing = face; shot = got; }
      if (tries <= 0) break;
    }
    if (!target || !shot) continue;
    const digs = s.carveR > 0 && s.id !== 'pellet';
    // (Nor does it bury its own rig under a shell that goes off in front of its nose.)
    const least = gun.kind === 'scatter' ? 0 : s.blastR + 70;
    if (shot.mate || shot.way < least || shot.miss > (gun.kind === 'scatter' ? 90 : gun.kind === 'emp' ? 110 : digs ? 1500 : 200)) continue;
    const turn: BuildOp = { t: 'part', at: gun.at, kind: gun.kind, facing };
    if (facing !== gun.facing && !draft.try(turn)) ops.push(turn);

    const guess = rngFloat(rng) < skill.leads ? (rngFloat(rng) < 0.6 ? (gx > target.x ? 1 : -1) : gx > target.x ? -1 : 1) * rngRange(rng, 60, 220) : 0;
    let flight: Shot = shot;
    let n = 0;
    while (t < COMBAT_TICKS - 40) {
      const p = pose(t);
      const lying = p.tilt > 55 || p.tilt < -55;
      if (p.air || lying) {
        // Not while it tumbles.
        t += 15;
        if (t > still + 60 && lying) break;
        continue;
      }
      if (rngFloat(rng) < skill.fires) {
        const [mx, my] = muzzleAt(gun, p);
        const [tx0, ty0] = spot(gun.kind, target, n % 2 === 1);
        const [dx, dy] = drift(target, t + flight.ticks, n % 3 === 2 ? 0 : guess);
        const got: Shot | null = tries > 0 ? solve(gun.kind, mx, my, facing, p.tilt, tx0 + dx, ty0 + dy, flight, target, dx, dy) : null;
        if (got && (got.miss <= flight.miss + 60 || t > still)) flight = got;
        if (flight.way >= least && !flight.mate && (t >= still || (got !== null && got.miss < 120))) {
          const angle = inArc(flight.angle + Math.round(offA + shake() * skill.angle * 0.5), facing, row.arc);
          const power = Math.max(1, Math.min(100, flight.power + Math.round(offP + shake() * skill.power * 0.5)));
          const o: Order = { t: 'fire', at: t, part: gun.at, angle, power };
          if (gun.kind === 'cluster') o.fuse = Math.max(12, Math.round(flight.ticks * 0.75));
          orders.push(o);
        }
        n++;
      }
      t += row.reload + rngRange(rng, 0, skill.clever ? 8 : 40);
    }
    yield;
  }
  return orders;
}

/** Whether a foe can be seen along a straight line, for finding cover. */
export function openLine(state: MatchState, x: number, y: number, foe: Foe): boolean {
  return rayGround(groundOf(state), x, y - 20, foe.x, foe.y - 20) < 0;
}
