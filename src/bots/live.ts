// A computer player in a live round: it drives, aims and fires while the battle runs, through the same acts as a
// person. The host's page calls `think` once per tick; the bot looks around ten times a second, does one thing at a
// time, and looks for a way only every few seconds. It uses only what its seat sees or has seen. Building is
// done before, by the bot's plan (plan.ts). A Core that is torn out looks after itself (sim/live.ts).

import {
  GRAVITY, HOP_RELOAD, PARTS, SHELLS, allied, combatTicks, coreState, fuelNow, groundOf, guardLeft, inArc, loaded, partIndex, seesNow, shellIndex, shellPath, turnBetween, wholeAngle,
} from '../sim/index';
import type { Combat, LiveAct, Part } from '../sim/index';
import { atan2Deg, cosDeg, hash3, makeRng, rngFloat, rngRange, sinDeg } from '../sim/fixed';
import type { Rng } from '../sim/fixed';
import { grounded, jointOf, rigMass, rigTilt } from '../sim/physics';
import { shapeOf } from '../sim/place';
import { isGun } from './builder';
import type { Drawing } from './drawings';
import { meets } from './gunner';
import type { Foe } from './gunner';
import { hopTo } from './pilot';
import type { Jets } from './pilot';
import { drawingOf, legsOf } from './plan';
import type { BotLevel } from './plan';
import { DROP, HOP, PUSH, floorsOf, reachSteps, wayTo } from './ways';
import type { Legs, Reach, Way } from './ways';

interface Skill {
  /** Ticks from seeing somebody to the first shot, and longest wait beyond the reload. */
  reacts: number;
  dawdles: number;
  /** Largest error of an aim (degrees, hundredths of the power), and how much of it is left after each shot at the same rig. */
  angle: number;
  power: number;
  learns: number;
  /** Share of the way a target moves during the flight that it allows for. */
  leads: number;
  /** Flights it tries out per look. */
  tries: number;
  /** Keeps the rig upright all the time, not only once it has fallen over. */
  balance: boolean;
}

const SKILLS: Readonly<Record<BotLevel, Skill>> = {
  easy: { reacts: 130, dawdles: 200, angle: 13, power: 14, learns: 0.95, leads: 0, tries: 1, balance: false },
  medium: { reacts: 60, dawdles: 80, angle: 7, power: 8, learns: 0.8, leads: 0.5, tries: 2, balance: true },
  hard: { reacts: 20, dawdles: 12, angle: 2.5, power: 2.5, learns: 0.6, leads: 0.9, tries: 3, balance: true },
};

/** It looks this often, and looks for a new place this often, in ticks. */
const LOOK = 6;
const RETHINK = 240;
/** So many places of the map it looks at per tick while it searches for a way: a fraction of a millisecond. */
const PLACES = 90;
/** Angles it goes through for one weapon before it takes the best. */
const TURNS = [0, 14, -14, 28, -28, 42, -42, 56, -56, 70, -70];

interface Aim { target: number; turn: number; angle: number; power: number; ticks: number; miss: number; score: number; mate: boolean; from: number; wait: number; off: number; offP: number }
interface Seen { seat: number; x: number; y: number; vx: number; vy: number }

export class LiveBot {
  private readonly skill: Skill;
  private c: Combat | null = null;
  private rng: Rng = makeRng(1);
  private plan: Drawing | null = null;
  private legs: Legs | null = null;
  private low = 0;
  private jets: Jets = { mass: 1, facing: [] };
  private way: Way | null = null;
  private search: Generator<void, Reach> | null = null;
  private at = 0;
  private wayAt = -RETHINK;
  private hopAt = -HOP_RELOAD;
  private dir = 0;
  private braced = false;
  private lastX = 0;
  private stuck = 0;
  private upright = false;
  private leanAt = -1;
  private readonly aims = new Map<number, Aim>();
  private gun = 0;
  private readonly since = new Map<number, number>();
  private guardUntil = -1;
  private called = 0;

  constructor(readonly seat: number, level: BotLevel) { this.skill = SKILLS[level]; }

  /** What it does at this tick. Call it once per tick of the battle, before the tick is computed. */
  think(c: Combat): LiveAct[] {
    if (c !== this.c) this.begin(c);
    if (this.search && c.before.live) {
      const s = this.search.next();
      if (s.done) { this.search = null; if (coreState(c, this.seat) === 'seated') this.choose(c, this.look(c), s.value); }
    }
    if (!c.before.live || (c.tick + this.seat) % LOOK !== 0 || c.tick >= combatTicks(c.before) || coreState(c, this.seat) !== 'seated') return [];
    const acts: LiveAct[] = [];
    this.findMates(c);
    const seen = this.look(c);
    this.drive(c, seen, acts);
    this.shoot(c, seen, acts);
    this.defend(c, acts);
    return acts;
  }

  private begin(c: Combat): void {
    this.c = c;
    this.rng = makeRng(hash3(c.before.seed, c.before.round * 16 + this.seat, 1301));
    this.plan = drawingOf(c.before.seed, this.seat);
    const rig = c.rigs[this.seat];
    if (rig) {
      const shape = shapeOf(rig);
      this.legs = legsOf(rig, shape);
      this.low = shape.bottom;
      this.jets = { mass: rigMass(c.world, c.rigOf[this.seat]!), facing: rig.parts.filter((p) => p.kind === 'thruster').map((p) => p.facing) };
    }
    this.way = null; this.search = null; this.at = 0; this.wayAt = -RETHINK; this.hopAt = -HOP_RELOAD; this.dir = 0; this.braced = false; this.stuck = 0; this.upright = false; this.leanAt = -1;
    this.aims.clear(); this.since.clear(); this.guardUntil = -1; this.called = 0; this.gun = 0;
  }

  /** The rigs of the others that it sees at this moment, the nearest first. */
  private look(c: Combat): Seen[] {
    const w = c.world;
    const me = w.rigCore[c.rigOf[this.seat]!]!;
    const out: Seen[] = [];
    for (let seat = 0; seat < c.rigOf.length; seat++) {
      const r = c.rigOf[seat]!;
      if (r < 0 || w.rigAlive[r] === 0 || allied(c.before, this.seat, seat)) continue;
      if (!seesNow(c, this.seat, seat)) { this.since.delete(seat); continue; }
      if (!this.since.has(seat)) this.since.set(seat, c.tick);
      const j = w.rigCore[r]!;
      out.push({ seat, x: w.jx[j]!, y: w.jy[j]!, vx: w.jvx[j]!, vy: w.jvy[j]! });
    }
    const far = (s: Seen): number => (s.x - w.jx[me]!) * (s.x - w.jx[me]!) + (s.y - w.jy[me]!) * (s.y - w.jy[me]!);
    return out.sort((a, b) => far(a) - far(b) || a.seat - b.seat);
  }

  // --- driving -------------------------------------------------------------------------------------------

  /** A good place to go: in the coming safe area, at the distance this rig likes, not beside a cliff or a mate. */
  private choose(c: Combat, seen: readonly Seen[], reach: Reach): void {
    const state = c.before;
    const f = floorsOf(groundOf(state));
    const legs = this.legs!;
    const x = c.world.jx[c.world.rigCore[c.rigOf[this.seat]!]!]!;
    const n = c.ruin.next;
    let foe: { x: number; y: number } | undefined = seen[0];
    if (!foe) {
      // Where somebody was last seen, else where a shot came from, else the middle.
      const known = c.known[this.seat]!.filter((k, s) => k !== null && !allied(state, this.seat, s) && c.lostAt[s]! < 0 && k.round >= state.round - 1);
      const k = known.sort((a, b) => Math.abs(a!.x - x) - Math.abs(b!.x - x))[0];
      if (k && Math.abs(k.x - x) > 200) foe = k;
    }
    const noise = c.heard[this.seat]!.find((h, s) => h !== null && !allied(state, this.seat, s));
    const middle = (n.left + n.right) / 2;
    const goal = noise ? Math.max(n.left + 200, Math.min(n.right - 200, x + noise.dir * [0, 2400, 4000, 6000][noise.far]!)) : middle;
    const { near, far } = this.plan!;
    let best = -1;
    let bestScore = -Infinity;
    const margin = 130 + legs.half;
    for (let i = 0; i < f.x.length; i += 2) {
      const cost = reach.cost[i]!;
      if (cost === Infinity || f.room[i]! < Math.min(440, legs.tall + 10)) continue;
      const fx = f.x[i]!, fy = f.y[i]! - this.low;
      const out = Math.max(0, n.left + margin - fx, fx - (n.right - margin)) + Math.max(0, fy + legs.tall * 0.4 - (n.floor - 60)) * 2;
      let score = (out > 0 ? -300 - out * 3 : 0) - cost * 0.18 - (f.brink[i]! < 100 ? (100 - f.brink[i]!) * 2 : 0);
      if (foe) {
        const d = Math.sqrt((foe.x - fx) * (foe.x - fx) + (foe.y - fy) * (foe.y - fy));
        if (d < near) score -= (near - d) * 0.8;
        if (d > far) score -= (d - far) * 0.8;
        const high = Math.abs(foe.y - fy);
        if (high > 280) score -= Math.min(700, (high - 280) * 0.9);
      } else score -= Math.abs(goal - fx) * 0.7;
      for (const m of this.mates) { const d = Math.abs(m.x - fx) + Math.abs(m.y - fy); if (d < 450) score -= (450 - d) * 0.6; }
      if (score > bestScore) { bestScore = score; best = i; }
    }
    this.way = best >= 0 ? wayTo(reach, best) : null;
    this.at = 0;
    this.wayAt = c.tick;
    this.stuck = 0;
  }

  private mates: Foe[] = [];
  private findMates(c: Combat): void {
    this.mates = [];
    if (!c.before.teams) return;
    const w = c.world;
    for (let seat = 0; seat < c.rigOf.length; seat++) {
      const r = c.rigOf[seat]!;
      if (seat === this.seat || r < 0 || w.rigAlive[r] === 0 || !allied(c.before, this.seat, seat)) continue;
      const j = w.rigCore[r]!;
      this.mates.push({ seat, x: w.jx[j]!, y: w.jy[j]!, round: 0, now: true, core: 1, low: 40, top: w.jy[j]! - w.rigY0[r]!, half: (w.rigX1[r]! - w.rigX0[r]!) / 2, armed: 1, thick: 0, edge: 0, frame: [] });
    }
  }

  private drive(c: Combat, seen: readonly Seen[], acts: LiveAct[]): void {
    const w = c.world;
    const r = c.rigOf[this.seat]!;
    const core = w.rigCore[r]!;
    const x = w.jx[core]!;
    const foot = w.jy[core]! + this.low;
    const vx = w.jvx[core]!;
    const tilt = rigTilt(w, r);
    const on = grounded(w, r);
    const run = c.runs.find((q) => q.seat === this.seat)!;
    const lies = tilt > 50 || tilt < -50;

    // Upright, or up again.
    if (run.lean === null && fuelNow(c, this.seat) > 3 && (this.skill.balance || lies) && c.tick >= this.leanAt) { acts.push({ t: 'lean', to: 0 }); this.upright = true; this.leanAt = c.tick + 40; }
    else if (!this.skill.balance && this.upright && tilt < 15 && tilt > -15 && on) { acts.push({ t: 'lean', to: null }); this.upright = false; }

    const done = !this.way || this.at >= this.way.x.length - 1;
    const outside = x < c.ruin.next.left + 60 || x > c.ruin.next.right - 60 || foot > c.ruin.next.floor;
    // (Eight bots do not look for a way in the same tick.)
    const wait = done && !outside && seen.length > 0 ? RETHINK * 1.5 : done ? RETHINK / 3 : RETHINK * 2;
    if (!this.search && on && !lies && c.tick >= this.seat * 5 + LOOK && c.tick - this.wayAt >= wait) this.search = reachSteps(groundOf(c.before), x, foot - 6, this.legs!, new Set(), PLACES);

    let dir = 0;
    const way = this.way;
    if (way && way.x.length > 1 && !lies) {
      const last = way.x.length - 1;
      let near = Infinity;
      let to = this.at;
      for (let j = this.at; j <= Math.min(last, this.at + 14); j++) {
        const d = Math.abs(way.x[j]! - x) + 0.6 * Math.abs(way.y[j]! - foot) + (j - this.at) * 2;
        if (d < near) { near = d; to = j; }
      }
      this.at = to;
      // Somewhere else than it meant to be.
      if (near > 170 && on && c.tick - this.wayAt > 60) this.wayAt = -RETHINK * 9;
      else if (this.at < last) {
        dir = way.x[this.at + 1]! >= way.x[this.at]! ? 1 : -1;
        const how = way.how[this.at + 1]!;
        const ready = c.tick >= this.hopAt + HOP_RELOAD;
        if (how === HOP && on && (x - way.x[this.at]!) * dir > -10) {
          const h = ready ? hopTo(way.x[this.at + 1]! - x, way.y[this.at + 1]! - foot, dir, vx, this.jets, fuelNow(c, this.seat)) : null;
          if (h) { acts.push({ t: 'hop', angle: h.angle, power: h.power }); this.hopAt = c.tick; } else if (c.tick > this.hopAt + 60) { dir = 0; if (ready) this.at = last; }
        } else if ((how === PUSH || (how !== DROP && Math.abs(x - this.lastX) < 1)) && on && this.dir !== 0) {
          // Something holds it: a hop, and if that does not help either, another way.
          if (++this.stuck > 6) {
            if (ready && fuelNow(c, this.seat) >= 30) { acts.push({ t: 'hop', angle: dir > 0 ? 65 : 115, power: Math.min(65, fuelNow(c, this.seat)) }); this.hopAt = c.tick; } else if (this.stuck > 25) { this.at = last; dir = 0; }
          }
        } else this.stuck = 0;
      }
    }
    this.lastX = x;
    if (dir !== this.dir) { acts.push({ t: 'drive', dir: dir as -1 | 0 | 1 }); this.dir = dir; }
    const brace = dir === 0 && on && Math.abs(vx) < 20 && !lies;
    if (brace !== this.braced) { acts.push({ t: 'brace', on: brace }); this.braced = brace; }
  }

  // --- shooting --------------------------------------------------------------------------------------------

  private shoot(c: Combat, seen: readonly Seen[], acts: LiveAct[]): void {
    const w = c.world;
    const r = c.rigOf[this.seat]!;
    const guns = c.rigs[this.seat]!.parts.filter((p) => isGun(p.kind) && loaded(c, this.seat, p.at) > 0);
    if (guns.length === 0) return;
    const tilt = rigTilt(w, r);
    if (tilt > 60 || tilt < -60) return;
    if (seen.length === 0) { this.call(c, guns, acts); return; }
    let tries = this.skill.tries;
    // One weapon after the other: it has two hands, too.
    for (let k = 0; k < guns.length && tries > 0; k++) {
      const gun = guns[this.gun++ % guns.length]!;
      const row = PARTS[partIndex(gun.kind)]!;
      const kind = shellIndex(row.shell!);
      const s = SHELLS[kind]!;
      const j = jointOf(w, r, gun.at);
      const x = w.jx[j]!, y = w.jy[j]!;
      const reach = (s.speed * s.life * 0.9) / 60;
      const foe = seen.find((q) => (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) < Math.min(reach, 2200) * Math.min(reach, 2200));
      if (!foe) continue;
      let aim = this.aims.get(gun.at);
      if (!aim || aim.target !== foe.seat) {
        aim = { target: foe.seat, turn: 0, angle: 0, power: 0, ticks: 40, miss: Infinity, score: Infinity, mate: false, from: Math.max(c.tick, this.since.get(foe.seat)! + this.skill.reacts), wait: 0, off: this.shake() * this.skill.angle, offP: this.shake() * this.skill.power };
        this.aims.set(gun.at, aim);
      }
      const facing = gun.facing + tilt;
      const lead = (this.skill.leads * aim.ticks) / 60;
      const tx = foe.x + Math.max(-260, Math.min(260, foe.vx * lead)), ty = foe.y - 2;
      const ready = c.tick >= aim.from + aim.wait && loaded(c, this.seat, gun.at) >= 1;
      const attempt = (angle: number): void => {
        if (Math.abs(turnBetween(facing, angle)) > row.arc) return;
        const power = s.drop < 0.1 ? 100 : powerFor(angle, tx - x, ty - y, c.before.wind * s.drift, GRAVITY * s.drop, s.speed, s.life, row.r + 3);
        if (power < 8 || power > 100.5) return;
        tries--;
        const p = shellPath(w.terrain!, c.before.wind, kind, x + cosDeg(angle) * (row.r + 3), y - sinDeg(angle) * (row.r + 3), angle, Math.min(100, Math.round(power))).points;
        const got = nearest(p, tx, ty);
        const ex = p[p.length - 2]! - x, ey = p[p.length - 1]! - y;
        const own = s.blastR > 0 && ex * ex + ey * ey < (s.blastR + 70) * (s.blastR + 70);
        const mate = this.mates.length > 0 && meets(p, this.mates, s.blastR);
        const score = got.miss + got.ticks * 0.15 + (own || mate ? 3000 : 0);
        if (score < aim.score) Object.assign(aim, { angle, power: Math.min(100, Math.round(power)), ticks: got.ticks, miss: got.miss, score, mate: own || mate });
      };
      if (aim.turn < TURNS.length) {
        // Still looking: from the straight line up and down, a few angles per look.
        const straight = atan2Deg(y - ty, tx - x);
        const up = tx >= x ? 1 : -1;
        if (s.drop < 0.1) { attempt(inArc(straight, facing, row.arc)); aim.turn = TURNS.length; }
        while (aim.turn < TURNS.length && tries > 0) attempt(wholeAngle(straight + up * (22 + TURNS[aim.turn++]!)));
        if (aim.miss > 40 && aim.turn < TURNS.length) continue;
      }
      if (!ready) continue;
      // What was good a moment ago is tried again from here and now.
      const { angle } = aim;
      aim.score = Infinity;
      aim.miss = Infinity;
      attempt(s.drop < 0.1 ? inArc(atan2Deg(y - ty, tx - x), facing, row.arc) : angle);
      const good = s.blastR * 0.8 + 45 + (s.carveR > 20 ? 60 : 0);
      if (aim.miss > good || aim.mate) { aim.turn = 0; aim.score = Infinity; aim.from = c.tick + 20; aim.wait = 0; continue; }
      const err = this.shake() * 0.4;
      acts.push({
        t: 'fire', part: gun.at, angle: wholeAngle(aim.angle + aim.off + err * this.skill.angle), power: Math.max(1, Math.min(100, Math.round(aim.power + aim.offP + err * this.skill.power))),
        ...(gun.kind === 'cluster' ? { fuse: Math.max(12, Math.round(aim.ticks * 0.75)) } : {}),
      });
      aim.off *= this.skill.learns;
      aim.offP *= this.skill.learns;
      aim.from = c.tick;
      aim.wait = row.reload + rngRange(this.rng, 0, this.skill.dawdles);
    }
  }

  /** A shot into the dark now and then: whoever sees the flash shows themselves by coming. */
  private call(c: Combat, guns: readonly Part[], acts: LiveAct[]): void {
    if (c.tick - this.called < 540 || this.dir !== 0) return;
    this.called = c.tick;
    const w = c.world;
    const gun = guns[rngRange(this.rng, 0, guns.length - 1)]!;
    if (gun.kind === 'emp') return;
    const row = PARTS[partIndex(gun.kind)]!;
    const kind = shellIndex(row.shell!);
    const j = jointOf(w, c.rigOf[this.seat]!, gun.at);
    const angle = wholeAngle(gun.facing + rigTilt(w, c.rigOf[this.seat]!));
    const p = shellPath(w.terrain!, c.before.wind, kind, w.jx[j]! + cosDeg(angle) * (row.r + 3), w.jy[j]! - sinDeg(angle) * (row.r + 3), angle, 90).points;
    const dx = p[p.length - 2]! - w.jx[j]!, dy = p[p.length - 1]! - w.jy[j]!;
    if (dx * dx + dy * dy > 350 * 350 && !meets(p, this.mates, SHELLS[kind]!.blastR)) acts.push({ t: 'fire', part: gun.at, angle, power: 90 });
  }

  private shake(): number { return rngFloat(this.rng) + rngFloat(this.rng) - 1; }

  // --- defences ---------------------------------------------------------------------------------------------

  private defend(c: Combat, acts: LiveAct[]): void {
    const own = c.guards.filter((g) => g.seat === this.seat);
    if (own.length === 0) return;
    const w = c.world;
    const me = w.rigCore[c.rigOf[this.seat]!]!;
    for (let i = 0; i < w.ns; i++) {
      if (w.shLive[i] === 0 || w.shOwner[i] === c.rigOf[this.seat]) continue;
      const dx = w.shX[i]! - w.jx[me]!, dy = w.shY[i]! - w.jy[me]!;
      if (dx * dx + dy * dy < 520 * 520 && dx * w.shVX[i]! + dy * w.shVY[i]! < 0) { this.guardUntil = c.tick + 50; break; }
    }
    for (const g of own) {
      const on = c.tick < this.guardUntil && guardLeft(c, this.seat, g.key) > 0;
      if (on !== g.held) acts.push({ t: 'guard', part: g.key, on });
    }
  }
}

/** The power (hundredths) with which a shell fired at this angle comes past a point, or -1. */
function powerFor(angle: number, dx: number, dy: number, ax: number, ay: number, speed: number, life: number, muzzle: number): number {
  const ux = cosDeg(angle), uy = -sinDeg(angle);
  const mx = dx - ux * muzzle, my = dy - uy * muzzle;
  const t2 = (2 * (mx * uy - my * ux)) / (ax * uy - ay * ux);
  if (!(t2 > 0)) return -1;
  const time = Math.sqrt(t2);
  if (time * 60 > life) return -1;
  return ((((mx - (ax * t2) / 2) * ux + (my - (ay * t2) / 2) * uy) / time) / speed) * 100;
}

function nearest(p: readonly number[], tx: number, ty: number): { miss: number; ticks: number } {
  let miss = Infinity;
  let ticks = 0;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2]!, ay = p[i - 1]!, ex = p[i]! - ax, ey = p[i + 1]! - ay;
    const l2 = ex * ex + ey * ey;
    const f = l2 > 0 ? Math.max(0, Math.min(1, ((tx - ax) * ex + (ty - ay) * ey) / l2)) : 0;
    const dx = ax + ex * f - tx, dy = ay + ey * f - ty;
    const d = dx * dx + dy * dy;
    if (d < miss) { miss = d; ticks = i / 2; }
  }
  return { miss: Math.sqrt(miss), ticks };
}
