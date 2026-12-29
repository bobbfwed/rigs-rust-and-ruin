// One try at a mission: reads the file of the player, builds, plays it with the hands of a person, and notes what happened.

import { transform } from 'esbuild';
import { createContext, runInContext } from 'node:vm';
import { makeBuilder, weigh } from './build.mjs';
import { makeEyes, namesOf } from './eyes.mjs';
import { SKILLS, makeHands } from './hands.mjs';
import { makeMe } from './me.mjs';
import { makeStory } from './story.mjs';

/** Of what lies behind the picture a try may know nothing. (No wall against somebody who means to cheat, but nobody gets there by accident.) */
const CLOSED = /\b(constructor|__proto__|prototype|globalThis|process|require|eval|Function)\b|\bimport\b/;

/** The two functions of a file, run where there is nothing but plain JavaScript. `random`: what Math.random is there, so that a try can be repeated. */
export async function readTry(text, random) {
  const bad = CLOSED.exec(text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));
  if (bad) throw new Error(`"${bad[0]}" may not be used in a try. It has no imports and knows only what the player sees.`);
  const { code } = await transform(text, { format: 'cjs', loader: 'js' });
  const exports = {}, said = [];
  const context = createContext({ exports, module: { exports }, console: { log: (...a) => said.push(a.map(String).join(' ')) } });
  runInContext('(r) => { Math.random = r; }', context)(random);
  // (In real time, and the machine may be busy.)
  runInContext(code, context, { timeout: 10000 });
  const out = context.module.exports;
  for (const name of ['build', 'play']) if (out[name] !== undefined && typeof out[name] !== 'function') throw new Error(`"${name}" has to be a function.`);
  if (!out.play && !out.build) throw new Error('The file exports neither build(b) nor play(me).');
  return { build: out.build ?? (() => {}), play: out.play ?? function* () {}, said };
}

/** The rig of a try, or why it is refused. */
export function buildTry(S, state, fn) {
  const { b, result } = makeBuilder(S, state);
  try { fn(b); } catch (e) { const r = result(); r.refused.push(e instanceof Error ? e.message : String(e.message ?? e)); return r; }
  return result();
}

/** Every so many ticks a picture is kept, and after whatever is worth one. */
const REGULAR = 30;

/** The highest joint of what still hangs together with a Core. */
function topOf(w, r) {
  const root = w.jBody[w.rigCore[r]];
  let y = Infinity;
  for (let j = w.rigJ0[r]; j < w.rigJ1[r]; j++) if (w.jBody[j] === root || w.tick === 0) y = Math.min(y, w.jy[j] - w.jr[j]);
  return y;
}
/** What is needed to draw a moment later on. The ground is copied only when it has changed. */
export function snapshot(S, c, pilot, last = null) {
  const w = c.world, t = w.terrain, holes = w.newCarves.length, n = w.nj, m = w.nb;
  const def = c.mission?.def;
  return {
    tick: c.tick, holes, ground: last && last.holes === holes ? last.ground : { w: t.w, h: t.h, mat: t.mat.slice() },
    nj: n, nb: m, jx: Float32Array.from(w.jx.subarray(0, n)), jy: Float32Array.from(w.jy.subarray(0, n)), jr: w.jr.slice(0, n), jFlags: w.jFlags.slice(0, n), jPart: w.jPart.slice(0, n), jFace: w.jPartFacing.slice(0, n), jRig: w.jRig.slice(0, n), jOn: Float32Array.from(w.jThrust.subarray(0, n)),
    bA: w.bA.slice(0, m), bB: w.bB.slice(0, m), bMat: w.bMat.slice(0, m), bBroken: w.bBroken.slice(0, m), bWear: w.bWear.slice(0, m),
    rigs: c.rigOf.flatMap((r, seat) => (r < 0 ? [] : [{ r, seat, core: w.rigCore[r], alive: w.rigAlive[r] !== 0, out: w.rigOut[r] !== 0, hp: w.rigHp[r], tilt: S.phys.rigTilt(w, r), y0: topOf(w, r), seen: seat === 0 || !def?.dark || S.sim.seesNow(c, 0, seat) }])),
    shells: Array.from({ length: w.ns }, (_, i) => i).filter((i) => w.shLive[i] !== 0).map((i) => ({ x: w.shX[i], y: w.shY[i], vx: w.shVX[i], vy: w.shVY[i], own: w.shOwner[i] === c.rigOf[0] })),
    things: c.mission ? c.mission.things.map((q) => ({ x: q.x, y: q.y, r: q.r, gone: q.goneAt >= 0 })) : [],
    ruin: c.ruin.kind === 'none' ? null : { kind: c.ruin.kind, left: c.ruin.left, right: c.ruin.right, floor: c.ruin.floor }, aim: pilot ? pilot.aim.angle : null,
  };
}

/**
 * So many ticks later than on the next one an act counts on the running page: what the browser and the way through the session take
 * (measured with tools/playpage.mjs, 2026-12-29: 35 to 50 ms with keys and mouse, 70 to 85 ms with fingers).
 */
export const LAG = { mouse: 3, touch: 5 };

/**
 * Plays. `play`: the generator function of the try. `seed`: of the hands. `film`: also keep pictures. `spy(what, ...)`: is told of every key, act
 * and tick, for the check of the hands. Returns what came of it.
 */
export function playTry(S, state, ops, play, { skill = 'average', seed = 1, film = false, spy = null, lag = LAG.mouse } = {}) {
  const { sim } = S, def = sim.missionById(state.mission), how = SKILLS[skill];
  if (!how) throw new Error(`There is no skill "${skill}": ${Object.keys(SKILLS).join(', ')}.`);
  const c = sim.startCombat(state, state.rigs.map((_, i) => (i === 0 ? { build: ops, orders: [] } : null)));
  const now = () => (c.tick * 1000) / 60, shots = [], names = namesOf(def);
  let story = null;
  const pilot = new S.Pilot((act) => { story?.act(act); spy?.('act', c.tick, act); sim.giveLive(c, { tick: c.tick + 1 + lag, seat: 0, act }); }, now);
  if (spy) { const hold = pilot.hold.bind(pilot); pilot.hold = (what, on, by) => { spy('key', now(), what, on); hold(what, on, by); }; }
  pilot.begin(c, 0);
  pilot.look(c, 0);
  story = makeStory(S, c, pilot, names, shots);
  const note = (text) => story.say(text);
  const hands = makeHands(S, pilot, how, S.makeRng(S.hash3(seed, 77, 5)), now, note);
  const eyes = makeEyes(S, c, pilot, how.delay, shots);
  eyes.push();
  let ended = false, error = null, errorAt = -1, given = false;
  const { me, check } = makeMe(S, c, pilot, eyes, hands, how, note, () => { given = true; }, (target) => story.aimAt(target));
  let task = null;
  const fail = (e) => { error = `${e?.message ?? e}`; errorAt = c.tick; story.say(`the hands let go of everything, because the program stopped: ${error}`); hands.letGo(); ended = true; };
  try { task = play(me); if (!task || typeof task.next !== 'function') { ended = true; if (task !== undefined) throw new Error('play has to be a generator: export function* play(me) { ... }'); } } catch (e) { fail(e); }

  const minds = def.foes.map((_, i) => [i + 1, S.mindFor(state, i + 1)]);
  const snaps = [], trail = [];
  const keep = () => { snaps.push(snapshot(S, c, pilot, snaps.at(-1) ?? null)); };
  if (film) keep();
  let count = 0, stuck = false, lying = false;
  while (!c.done && !given) {
    if (!ended) { try { if (task.next().done) ended = true; } catch (e) { fail(e); } check(); }
    // (How it stood when it was decided: afterwards nobody drives any more.)
    if (c.mission.endAt < 0) { stuck = pilot.stuck; lying = pilot.lying; }
    hands.tick();
    pilot.look(c, 0);
    for (const [seat, mind] of minds) for (const act of mind.think(c)) sim.giveLive(c, { tick: c.tick, seat, act });
    sim.stepCombat(c);
    eyes.push();
    story.tick();
    spy?.('tick', c.tick, { c, pilot, me });
    if (film) {
      const n = story.moments.length;
      if (n > count || c.tick % REGULAR === 0 || c.done) keep();
      count = n;
      if (c.tick % 6 === 0) { const j = c.world.rigCore[c.rigOf[0]]; trail.push(c.tick, c.world.jx[j], c.world.jy[j]); }
    }
  }
  if (given && !c.done) { story.say('you give up'); if (film) keep(); }
  const result = sim.missionResult(c), j = c.world.rigCore[c.rigOf[0]];
  return {
    result, given, error, errorAt, lines: story.lines().map((l) => ({ t: l.tick / 60, text: l.text })), shots: shots.length,
    end: { x: c.world.jx[j], y: c.world.jy[j], tick: c.tick }, stuck, lying, film: film ? { snaps, trail, moments: story.moments, tracks: story.tracks } : null,
  };
}
export { weigh };
