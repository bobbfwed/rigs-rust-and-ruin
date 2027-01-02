// Finds the mistakes in the data of a mission, for its author and for the test that runs over all of them. It looks at the data,
// and lets every rig stand alone where it begins for a moment. Whether a mission can be won, and is any fun, it cannot say.

import { Draft, partName } from './build';
import { startCombat, stepCombat } from './combat';
import { BEAMS_MAX, PARTS, TUNE_MOST, WIND_MAX, isWheel, partIndex } from './constants';
import { flightOf } from './fuel';
import { groundOf } from './ground';
import { PLAYER, createMission, lampX, lampY, rigOfSpec } from './mission';
import { addMission } from './missions/index';
import { BRIEF_MOST } from './missions/types';
import type { FirstRig, MissionDef, ThingDef } from './missions/types';
import { restLoads, rigTilt } from './physics';
import { shapeOf } from './place';
import { solidAt, surfaceBelow } from './terrain';
import type { Terrain } from './terrain';
import { MAX_SEATS } from './types';
import type { BuildOp, MatchState } from './types';

/** The session stops every battle after two minutes, and a mission needs some seconds of that for its end. */
const SECS_MOST = 115;
/** More than this no rig of the game weighs, by far. */
const BALLAST_MOST = 5000;
/** Faster than this fuel would be back before anybody has seen that it was gone. */
const REFUEL_MOST = 10;
/** A rig that had to be moved further than this from its point stands somewhere else than its author meant. */
const MOVED = 80;
/** A traveller stops up to so far before or behind the place it is sent to. */
const STOPS_NEAR = 30;
/** So long every rig stands alone, in ticks, and leaning no more than this at the end. */
const STANDS_TICKS = 150;
const STANDS_LEAN = 40;

/** Every mistake in a mission, in words; an empty list if there is none. */
export function missionFaults(def: MissionDef): string[] {
  const out: string[] = [];
  const say = (text: string): void => { out.push(text); };
  const { map, goal, start } = def;

  for (const [name, text] of [['id', def.id], ['title', def.title], ['hint', def.hint]] as const) if (text.trim() === '') say(`The ${name} is empty.`);
  if (def.brief !== undefined && (def.brief.trim() === '' || def.brief.length > BRIEF_MOST)) say(`The brief has to have 1 to ${BRIEF_MOST} characters.`);
  if (!(def.secs >= 5 && def.secs <= SECS_MOST)) say(`secs is ${def.secs}: it has to be from 5 to ${SECS_MOST}.`);
  if (!Number.isInteger(def.money) || def.money < 0) say(`money is ${def.money}: it has to be a whole number.`);
  if (!Number.isInteger(def.seed) || def.seed < 0 || def.seed > 4294967295) say(`seed is ${def.seed}: it has to be a whole number of 32 bits.`);
  if (!(Math.abs(def.wind) <= WIND_MAX)) say(`wind is ${def.wind}: the strongest in the game is ${WIND_MAX}.`);
  if (def.hits !== undefined && !(def.hits >= 1)) say(`hits is ${def.hits}: it has to be 1 or more.`);
  if (def.refuel !== undefined && !(Number.isInteger(def.refuel) && def.refuel >= 1 && def.refuel <= REFUEL_MOST)) say(`refuel is ${def.refuel}: it has to be a whole number from 1 to ${REFUEL_MOST}.`);
  if (map.ruin?.wait !== undefined && !(map.ruin.wait >= 0 && map.ruin.wait + (map.ruin.secs ?? 0) <= def.secs)) say(`The ruin waits ${map.ruin.wait} seconds: it would still be moving when the mission is over.`);
  if (def.foes.length + 1 > MAX_SEATS) say(`${def.foes.length} foes and friends: there is room for ${MAX_SEATS - 1}.`);
  const sized = map.w >= 200 && map.w <= 14000 && map.h >= 200 && map.h <= 4000;
  if (!sized) say(`The map is ${map.w} x ${map.h}: it has to be from 200 x 200 to 14000 x 4000.`);

  // Names.
  const things = new Map<string, ThingDef>();
  for (const t of def.things) {
    if (things.has(t.id)) say(`Two things are called ${t.id}.`);
    things.set(t.id, t);
  }
  const named = (what: string, ids: readonly string[], kind: ThingDef['t']): void => {
    if (ids.length === 0) say(`${what} names nothing.`);
    if (new Set(ids).size < ids.length) say(`${what} names something twice.`);
    for (const id of ids) {
      const t = things.get(id);
      if (!t) say(`${what} names ${id}, which is not there.`);
      else if (t.t !== kind) say(`${what} names ${id}, which is a ${t.t} and no ${kind}.`);
    }
  };
  def.cogs.forEach((k, i) => {
    const what = `Challenge ${i + 1} (${k.t})`;
    if (k.t === 'time' && !(k.secs > 0 && k.secs < def.secs)) say(`${what}: ${k.secs} seconds, and the mission ends after ${def.secs}.`);
    if (k.t === 'time' && goal.t === 'survive' && k.secs < goal.secs) say(`${what}: nobody can survive ${goal.secs} seconds in ${k.secs}.`);
    if (k.t === 'money' && !(k.most >= 0 && k.most < def.money)) say(`${what}: ${k.most} is no challenge with ${def.money} to spend.`);
    if (k.t === 'fetch') named(what, k.ids, 'cog');
    if (k.t === 'shoot' || k.t === 'spare') named(what, k.ids, 'lamp');
    if (k.t === 'spare') for (const id of k.ids) if ((goal.t === 'destroy' && goal.lamps?.includes(id)) || def.cogs.some((o) => o.t === 'shoot' && o.ids.includes(id))) say(`${what}: ${id} has to be shot for something else.`);
    if (def.cogs.slice(0, i).some((o) => JSON.stringify(o) === JSON.stringify(k))) say(`${what} is there twice.`);
  });

  // Rigs, by the rules of building.
  const mine = rigOfSpec(def.rig, PLAYER);
  const rigs: [string, FirstRig][] = [['The first rig', def.rig], ...def.foes.map((f, i): [string, FirstRig] => [`The rig of ${f.name || `foe ${i + 1}`}`, f.rig])];
  for (const [who, spec] of rigs) for (const fault of rigFaults(spec)) say(`${who}: ${fault}`);
  if (def.keep && mine.parts.length === 0) say('keep is set, and the first rig has no parts.');

  // The goal.
  if (goal.t === 'reach' || goal.t === 'escort') {
    const { zone } = goal;
    if (!(zone.w > 0 && zone.h > 0) || zone.x < 0 || zone.y < 0 || zone.x + zone.w > map.w || zone.y + zone.h > map.h) say('The zone reaches out of the map.');
  }
  if (goal.t === 'escort') {
    if (!def.foes.some((f) => f.ward && (f.mind.t === 'traveller' || f.mind.t === 'bot'))) say('There is no ward to be escorted (its mind has to be traveller or bot).');
  } else if (goal.t === 'reach') {
    const { bring } = goal;
    if (bring) {
      const have = mine.parts.filter((p) => p.kind === bring.part).length;
      if (!Number.isInteger(bring.n) || bring.n < 1) say(`bring asks for ${bring.n} parts.`);
      else if (have < bring.n) say(`bring asks for ${bring.n} of ${partName(bring.part)}, and the first rig has ${have}.`);
    }
  } else if (goal.t === 'destroy') {
    if (goal.lamps) named('The goal', goal.lamps, 'lamp');
    if (!goal.lamps?.length && !def.foes.some((f) => !f.friend && !f.extra)) say('There is nothing to destroy: it would be won at once.');
  } else if (!(goal.secs > 0 && goal.secs < def.secs)) say(`Surviving ${goal.secs} seconds: the mission has to last longer than that, and ends after ${def.secs}.`);

  // How the others behave.
  for (const f of def.foes) {
    const rig = rigOfSpec(f.rig, 1);
    const { mind } = f;
    if (f.name.trim() === '') say('A foe has no name.');
    if (!(f.hits >= 1)) say(`${f.name}: hits is ${f.hits}, it has to be 1 or more.`);
    if (f.ward && !f.friend) say(`${f.name} is a ward and no friend.`);
    if (f.aims && (f.friend || mind.t === 'bot')) say(`${f.name}: aims means nothing for ${f.friend ? 'a friend' : 'the mind bot'}.`);
    if (f.aims === 'ward' && !def.foes.some((o) => o.ward)) say(`${f.name} aims at wards, and there are none.`);
    if (f.friend && f.extra) say(`${f.name} is a friend: extra means nothing there.`);
    const armed = rig.parts.some((p) => PARTS[partIndex(p.kind)]!.shell !== undefined);
    if ((mind.t === 'turret' || mind.t === 'bot') && !armed) say(`${f.name} is to shoot and has no weapon.`);
    if ((mind.t === 'patrol' || mind.t === 'chaser' || mind.t === 'traveller') && !rig.parts.some((p) => isWheel(p.kind))) say(`${f.name} is to drive and has no wheels.`);
    if (mind.t === 'flier') {
      if (!flightOf(rig).flies) say(`${f.name} is to fly, and its thrusters do not lift it.`);
      if (mind.stops.length === 0) say(`${f.name} is to fly, and has nowhere to go.`);
      for (const [x, y] of mind.stops) if (x < 0 || x > map.w || y < 0 || y > map.h) say(`${f.name}: the stop ${x}, ${y} is out of the map.`);
    }
    if (mind.t === 'patrol' && Math.abs(mind.x1 - mind.x0) < 80) say(`${f.name}: the ends of its patrol are too close to each other.`);
    for (const x of mind.t === 'patrol' ? [mind.x0, mind.x1] : mind.t === 'traveller' ? [mind.x] : []) if (x < 0 || x > map.w) say(`${f.name}: ${x} is out of the map.`);
    if ('slack' in mind && !(mind.slack >= 0 && mind.every > 0 && mind.range > 0)) say(`${f.name}: range, slack and every have to be above 0 (slack may be 0).`);
    if (mind.t === 'turret' && mind.crooked !== undefined && !(mind.crooked > 0)) say(`${f.name}: crooked has to be above 0.`);
    if (mind.t === 'chaser' && mind.shoots !== undefined && !(mind.shoots > 0 && mind.shoots <= mind.range)) say(`${f.name}: shoots has to be above 0 and no more than its range.`);
  }
  if (!sized || def.foes.length + 1 > MAX_SEATS) return out;

  // The ground. (From here on it is really built and tried.)
  let state: MatchState;
  try {
    state = createMission(addMission(def).id);
  } catch (e) {
    say(`It cannot be built: ${e instanceof Error ? e.message : String(e)}`);
    return out;
  }
  const ground = groundOf(state);
  const outside = (x: number, y: number): boolean => x < 0 || y < 0 || x > map.w || y > map.h;
  const spot = (who: string, x: number, y: number): void => {
    if (outside(x, y)) say(`${who} is out of the map.`);
    else if (solidAt(ground, x, y)) say(`${who} is inside the ground${above(ground, x, y)}.`);
  };
  for (const t of def.things) {
    spot(`The ${t.t} ${t.id}`, t.x, t.y);
    if (t.t === 'lamp' && t.path) {
      if (!(t.path.secs > 0)) say(`The lamp ${t.id} needs some time for its path.`);
      spot(`The end of the path of the lamp ${t.id}`, lampX(t, t.path.secs * 60), lampY(t, t.path.secs * 60));
    }
    if (t.t === 'can' && !(t.fuel > 0)) say(`The can ${t.id} is empty.`);
    if (t.t === 'mine' && t.power !== undefined && !(t.power > 0)) say(`The mine ${t.id} has no power.`);
    if (t.t === 'lamp' && t.hits !== undefined && (!Number.isInteger(t.hits) || t.hits < 1)) say(`The lamp ${t.id} takes ${t.hits} hits.`);
  }
  if (goal.t === 'reach' || goal.t === 'escort') {
    const { zone } = goal;
    const inside = (x: number, y: number, spare = 0): boolean => x >= zone.x + spare && x <= zone.x + zone.w - spare && y >= zone.y && y <= zone.y + zone.h;
    const wards = state.rigs.filter((r) => def.foes[r.seat - 1]?.ward);
    if (goal.t === 'reach') {
      if (inside(state.rigs[PLAYER]!.x, state.rigs[PLAYER]!.y)) say('The rig begins in the zone: it would be won at once.');
    } else {
      if (wards.length > 0 && wards.every((r) => inside(r.x, r.y))) say('All wards begin in the zone: it would be won at once.');
      for (const r of wards) {
        const { name, mind } = def.foes[r.seat - 1]!;
        // (Where the way of a bot ends nobody can say.)
        if (mind.t === 'bot') continue;
        const x = mind.t === 'traveller' ? mind.x : r.x;
        const floor = mind.t === 'traveller' ? surfaceBelow(ground, x, zone.y) : 0;
        const y = mind.t === 'traveller' ? floor - shapeOf(r).bottom : r.y;
        if (floor < 0 || !inside(x, y, mind.t === 'traveller' ? STOPS_NEAR : 0)) say(`The way of ${name} does not end in the zone.`);
      }
    }
    if (!hasAir(ground, zone.x, zone.y, zone.w, zone.h)) say('The zone lies inside the ground.');
  }
  const safe = state.ruin;
  if (start.x < safe.left || start.x > safe.right || start.y > safe.floor) say('The rig begins outside the safe area.');

  // Every rig where it begins.
  [{ name: 'The first rig', x: start.x, y: start.y }, ...def.foes].forEach((p, seat) => {
    const who = p.name || `Foe ${seat}`;
    if (outside(p.x, p.y)) { say(`${who} begins out of the map.`); return; }
    if (solidAt(ground, p.x, p.y)) { say(`${who} begins inside the ground${above(ground, p.x, p.y)}.`); return; }
    if (surfaceBelow(ground, p.x, p.y) < 0) { say(`${who} has no ground below its point.`); return; }
    const rig = state.rigs[seat]!;
    if (Math.abs(rig.x - p.x) > MOVED) say(`${who} does not fit at x = ${p.x}: it was put down at ${rig.x}.`);
    const c = startCombat(state, state.rigs.map(() => null), { only: seat });
    const w = c.world;
    const r = c.rigOf[seat]!;
    while (c.tick < STANDS_TICKS && !c.done) stepCombat(c);
    let broken = 0;
    for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) broken += w.bBroken[b]!;
    if (w.rigAlive[r] === 0) say(`${who} loses its Core where it begins, all by itself.`);
    else if (broken > 0) say(`${who} breaks where it begins, all by itself: ${broken} beams.`);
    else if (Math.abs(rigTilt(w, r) + w.rigSlope[r]!) > STANDS_LEAN) say(`${who} falls over where it begins.`);
  });
  return out;
}

/** What the rules of building have against a rig, and whether it holds up its own weight. */
function rigFaults(spec: FirstRig): string[] {
  if (typeof spec === 'string') return [];
  const out: string[] = [];
  const rig = rigOfSpec(spec, PLAYER);
  for (const what of ['engine', 'tread'] as const) {
    const n = spec[what] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > TUNE_MOST) out.push(`${what} is ${n}, it has to be from 0 to ${TUNE_MOST}.`);
  }
  if (spec.ballast !== undefined && !(spec.ballast >= 0 && spec.ballast <= BALLAST_MOST)) out.push(`ballast is ${spec.ballast}, it has to be from 0 to ${BALLAST_MOST}.`);
  // Built up once more from the bare cradle, with money for everything. A beam that hangs on a later one has to wait for it.
  const draft = new Draft({ ...rig, credits: 1e9, beams: [], parts: [] }, { round: Infinity, beams: BEAMS_MAX });
  let todo: BuildOp[] = rig.beams.map((b) => ({ t: 'beam', a: b.a, b: b.b, mat: b.mat }));
  for (let before = Infinity; todo.length > 0 && todo.length < before;) {
    before = todo.length;
    todo = todo.filter((op) => draft.try(op) !== null);
  }
  const named = (op: BuildOp): string => (op.t === 'beam' ? `the ${op.mat} beam from ${at(op.a)} to ${at(op.b)}` : op.t === 'part' ? `the ${partName(op.kind)} at ${at(op.at)}` : op.t);
  for (const op of [...todo, ...rig.parts.map((p): BuildOp => ({ t: 'part', at: p.at, kind: p.kind, facing: p.facing }))]) {
    // (The same part twice would only be turned.)
    const twice = op.t === 'part' && draft.partAt(op.at);
    const no = twice ? { message: 'There is a part on that joint already.' } : draft.try(op);
    if (no) out.push(`${named(op)}: ${no.message}`);
  }
  if (out.length > 0) return out;
  const rest = restLoads(rig);
  if (!rest.stable) out.push('it does not come to rest under its own weight.');
  else if (rest.load.some((l) => Math.abs(l) >= 1)) out.push('it breaks under its own weight.');
  return out;
}

const at = (key: number): string => `(${(key % 256) - 128}, ${Math.floor(key / 256) - 128})`;

/** Where the ground above a buried point ends, to help its author. */
function above(t: Terrain, x: number, y: number): string {
  for (let up = 2; up <= 400; up += 2) if (!solidAt(t, x, y - up)) return `, which begins at y = ${Math.round(y - up)} there`;
  return '';
}

/** Whether there is a place in a rectangle where a Core could be. */
function hasAir(t: Terrain, x: number, y: number, w: number, h: number): boolean {
  for (let py = y + 5; py < y + h; py += 10) for (let px = x + 5; px < x + w; px += 10) if (!solidAt(t, px, py)) return true;
  return false;
}
