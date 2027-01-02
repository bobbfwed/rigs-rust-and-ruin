// Measures the routes that the game works out for a click (src/route): how often the rig gets there, how near, how long it takes,
// why not, and how long the computing takes. Every route is then run in a real rehearsal from its orders alone, and in the battle of all rigs.
// Usage: node tools/routes.mjs [--stops=40] [--maps=terraces,shelf,quarry,longgorge,yard,hollow] [--rigs=starter,grown,tall,flyer] [--seed=1]
//        [--anywhere] (also places that `reachSteps` does not offer: random points of the map) [--jobs=N] [--list] (every miss)
//        [--air] (for rigs that fly: places in the air to hang at, in the open, beside a ledge, under a roof; every other time two of them)
//        [--gear=jets|legs] (another device to get level)
//        [--several] (three stops with waits in one route) [--root=folder] (other sources, to compare)
// Half of the stops are near (less than 700 to the side), the other half anywhere the rig can probably get to.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');

const entry = `
import { COMBAT_TICKS, applyBuild, createMatch, finishCombat, rehearse, checkPlan, startCombat, stepCombat } from './src/sim/index';
import { hash3, makeRng, rngFloat, rngRange } from './src/sim/fixed';
import { startingRig } from './src/sim/build';
import { towerRig, RigDraft } from './src/sim/presets';
import { botPlan } from './src/bots/plan';
import { meansAir, reachSteps, routeSteps } from './src/route/index';
import { airCost, airFrom, airSteps, clearAt } from './src/route/air';
import { bodyOf, flightTicks } from './src/route/fly';
import { floorsOf } from './src/route/ways';
import { shapeOf } from './src/sim/place';
import { groundOf, runSteps, standing, flightOf } from './src/sim/index';
import { Trial } from './src/route/trial';

// Ticks times beams, counted here as well: unlike the time it is the same on every computer.
let work = 0;
const step = Trial.prototype.step;
Trial.prototype.step = function (n = 1) { work += n * this.size; return step.call(this, n); };

const joined = (a, b) => ({ ...a, beams: [...a.beams, ...b.beams.filter((p) => !a.beams.some((q) => q.a === p.a && q.b === p.b))], parts: [...a.parts, ...b.parts] });
function tall() {
  const t = towerRig(0, 0, 0, true, 8), s = startingRig(0, 40);
  return { ...t, beams: [...t.beams, ...s.beams.slice(0, 2), ...s.beams.slice(9, 11)], parts: [...t.parts, ...s.parts.filter((p) => p.kind === 'wheel')] };
}
/** The first rig with two thrusters on braced arms, and four tanks. */
function flyer() {
  const d = new RigDraft(0, 0, 0);
  for (const s of [-1, 1]) {
    d.beam(4 * s, 3, 8 * s, 1, 'steel').beam(4 * s, -1, 8 * s, 1, 'steel');
    d.part(8 * s, 1, 'thruster', 90).part(4 * s, -1, 'tank').part(2 * s, -4, 'tank');
  }
  return joined(startingRig(0, 40), d.rig);
}
const grownStates = new Map();
/** A bot match, some rounds on: its largest rig, on the ground that they left. */
function grown(map, seed) {
  const key = map + seed;
  if (!grownStates.has(key)) {
    let s = createMatch({ map, seed, seats: 2 });
    for (let r = 1; r < 6 && !s.over; r++) {
      const c = startCombat(s, s.rigs.map((g) => (g.alive ? botPlan(s, g.seat, 'medium') : null)));
      while (!c.done) stepCombat(c);
      const next = finishCombat(c);
      if (next.over || next.rigs.filter((g) => g.alive).length < 2) break;
      s = next;
    }
    grownStates.set(key, s);
  }
  return grownStates.get(key);
}

export function stateFor(name, map, seed) {
  if (name === 'grown') {
    const s = grown(map, seed);
    const best = s.rigs.filter((r) => r.alive).sort((a, b) => b.beams.length - a.beams.length)[0];
    return { state: s, seat: best.seat };
  }
  const s = createMatch({ map, seed, seats: 4 });
  const seat = seed % 4;
  if (name !== 'starter') {
    const rig = name === 'tall' ? tall() : flyer();
    s.rigs[seat] = { ...s.rigs[seat], beams: rig.beams, parts: rig.parts };
  }
  return { state: s, seat };
}

function run(steps, times) {
  let worst = 0, all = 0;
  for (;;) {
    const t0 = performance.now();
    const s = steps.next();
    const took = performance.now() - t0;
    all += took;
    if (took > worst) worst = took;
    if (s.done) { times.push({ all, worst }); return s.value; }
  }
}

/** Places in the air that a rig can get to: in the open (0), close beside the end of a ledge (1), under a roof (2). */
function aloft(state, seat, kind, rng, count) {
  const ground = groundOf(state), f = floorsOf(ground), rig = state.rigs[seat], shape = shapeOf(rig), body = bodyOf(shape), at = standing(state, rig);
  const air = runSteps(airSteps(ground)), ways = runSteps(airFrom(air, at.x, at.y, body.need, null, 9000));
  const most = Math.min(800, flightOf(rig).seconds * 60 * 0.6);
  const out = [];
  for (let k = 0; k < 40000 && out.length < count; k++) {
    const n = rngRange(rng, 0, f.x.length - 1);
    let x = f.x[n], y = f.y[n];
    if (kind === 0) { if (f.room[n] < 440) continue; y -= rngRange(rng, 130, 400); }
    if (kind === 1) {
      if (f.brink[n] > 25) continue;
      x += (rngFloat(rng) < 0.5 ? -1 : 1) * rngRange(rng, 25, 90); y += rngRange(rng, -110, 30);
    }
    if (kind === 2) { if (f.room[n] < 200 || f.room[n] > 420) continue; y -= rngRange(rng, 125, Math.round(f.room[n] - body.need)); }
    if (!meansAir(ground, shape, x, y) || clearAt(air, x + body.mx, y + body.my) < body.need || flightTicks(airCost(ways, x + body.mx, y + body.my)) > most) continue;
    out.push([x, y]);
  }
  return out;
}

export function measure(job) {
  const { state, seat } = stateFor(job.rig, job.map, job.seed);
  if (job.gear) state.rigs[seat] = { ...state.rigs[seat], gear: job.gear };
  const reachTimes = [], times = [];
  const places = run(reachSteps(state, seat, []), reachTimes);
  const rng = makeRng(hash3(job.seed, job.map.length * 7 + job.rig.length, 99));
  const start = state.rigs[seat];
  const all = Array.from({ length: places.length / 2 }, (_, i) => [places[2 * i], places[2 * i + 1]]);
  const near = all.filter(([x]) => Math.abs(x - start.x) < 700);
  const out = [];
  const high = job.air ? [0, 1, 2].map((kind) => aloft(state, seat, kind, rng, job.stops)) : [];
  for (let k = 0; k < job.stops; k++) {
    const pick = () => { const from = k % 2 === 0 && near.length > 0 ? near : all; return from[rngRange(rng, 0, from.length - 1)]; };
    let stops;
    if (job.air) {
      const kind = k % 3, p = high[kind][k];
      if (!p) continue;
      stops = [{ x: p[0], y: p[1], wait: 90 }];
      // Every other time a second one, near it if there is any.
      const near = high.flat().filter((q) => q !== p && Math.abs(q[0] - p[0]) < 500 && Math.abs(q[1] - p[1]) < 400);
      if (k % 2 && near.length > 0) { const q = near[rngRange(rng, 0, near.length - 1)]; stops.push({ x: q[0], y: q[1], wait: 60 }); }
    } else if (job.anywhere) stops = [{ x: Math.max(100, Math.min(9000, start.x + (rngFloat(rng) - 0.5) * 2400)), y: start.y + (rngFloat(rng) - 0.5) * 900, wait: 0 }];
    else if (job.several) stops = [0, 1, 2].map(() => { const [x, y] = pick(); return { x, y, wait: 60 }; });
    else { const [x, y] = pick(); stops = [{ x, y, wait: 0 }]; }
    work = 0;
    const r = run(routeSteps(state, seat, { build: [], orders: [] }, stops), times);
    const checked = checkPlan(state, seat, { build: [], orders: r.orders, stops });
    const real = checked.ok ? rehearse(state, seat, checked.value) : null;
    const n = real ? real.ticks : 0;
    let same = real !== null;
    for (let i = 0; real && i <= n && 2 * i < r.path.length; i++) if (real.x[i] !== r.path[2 * i] || real.y[i] !== r.path[2 * i + 1]) { same = false; break; }
    // And in the battle of all rigs, the others only standing there: from the moment on at which one of them is near it may go another way.
    let apart = '';
    if (real) {
      const c = startCombat(state, state.rigs.map((g) => (g.seat === seat ? checked.value : null))), w = c.world, me = c.rigOf[seat];
      let met = false;
      while (!c.done && c.tick < n && !apart) {
        stepCombat(c);
        for (let q = 0; q < w.nr; q++) if (q !== me && Math.max(w.rigX0[q] - w.rigX1[me], w.rigX0[me] - w.rigX1[q], w.rigY0[q] - w.rigY1[me], w.rigY0[me] - w.rigY1[q]) < 40) met = true;
        const j = w.rigCore[me];
        if (Math.fround(w.jx[j]) !== real.x[c.tick] || Math.fround(w.jy[j]) !== real.y[c.tick]) apart = met ? 'met' : 'alone';
      }
    }
    const last = stops[stops.length - 1];
    const lies = real ? Math.abs(real.tilt[n]) > 60 || real.coreOut || !real.alive : false;
    out.push({ rig: job.rig + (job.air ? ['-open', '-ledge', '-roof'][k % 3] : ''), map: job.map, seed: job.seed, seat, x0: Math.round(start.x), y0: Math.round(start.y), stops, why: r.why, arrive: r.arrive, orders: r.orders.length, refused: checked.ok ? '' : checked.message,
      same, apart, lies, broken: real ? real.broken : 0, off: real ? Math.abs(real.x[n] - last.x) : 0, end: real ? [Math.round(real.x[n]), Math.round(real.y[n])] : [], ...times.at(-1), work: work / 1000 });
  }
  return { rows: out, reach: reachTimes[0], places: all.length };
}
`;

async function main() {
  const args = process.argv.slice(2);
  const flag = (name, or) => { const a = args.find((s) => s === `--${name}` || s.startsWith(`--${name}=`)); return a === undefined ? or : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
  const root = flag('root') ? resolve(String(flag('root'))) : here;
  const dir = mkdtempSync(join(tmpdir(), 'rrr-routes-'));
  const file = join(dir, 'routes.mjs');
  await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'error' });
  const stops = Number(flag('stops', 40));
  const seed0 = Number(flag('seed', 1));
  const each = Math.min(stops, 10);
  const jobs = [];
  for (const rig of String(flag('rigs', 'starter,grown,tall,flyer')).split(',')) for (const map of String(flag('maps', 'terraces,shelf,quarry,longgorge,yard,hollow')).split(',')) {
    for (let k = 0; k * each < stops; k++) jobs.push({ rig, map, seed: seed0 + k, stops: each, anywhere: !!flag('anywhere'), several: !!flag('several'), gear: flag('gear', ''), air: !!flag('air') });
  }
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, Number(flag('jobs', Math.max(1, Math.floor(cpus().length / 3))))) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { file } });
    let at = null;
    const more = () => { clearTimeout(at); if (next < jobs.length) { const job = jobs[next++]; at = setTimeout(() => { console.log('NO END', JSON.stringify(job)); process.exit(1); }, 90000); w.postMessage(job); } else { w.terminate(); done(); } };
    w.on('message', (m) => { if (m.error) { console.log(m.error); process.exitCode = 1; } else results.push(m); more(); });
    w.on('error', fail);
    more();
  })));
  rmSync(dir, { recursive: true, force: true });

  const rows = results.flatMap((r) => r.rows);
  const pct = (n, of) => (of > 0 ? `${((n / of) * 100).toFixed(0)}%` : '-').padStart(5);
  const at = (list, q) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };
  const line = (name, list) => {
    const got = list.filter((r) => r.why === null);
    const whys = {};
    for (const r of list) if (r.why) whys[r.why] = (whys[r.why] ?? 0) + 1;
    console.log(name.padEnd(20), String(list.length).padStart(4), pct(got.length, list.length), pct(list.filter((r) => r.lies).length, list.length), pct(list.filter((r) => r.broken > 0).length, list.length),
      at(got.map((r) => r.off), 0.5).toFixed(0).padStart(5), at(got.map((r) => r.off), 0.95).toFixed(0).padStart(5), (at(got.map((r) => r.arrive.at(-1)), 0.5) / 60).toFixed(1).padStart(6), String(at(list.map((r) => r.orders), 0.95)).padStart(6),
      at(list.map((r) => r.all), 0.5).toFixed(0).padStart(6), at(list.map((r) => r.all), 0.95).toFixed(0).padStart(6), at(list.map((r) => r.all), 1).toFixed(0).padStart(6), at(list.map((r) => r.worst), 0.9).toFixed(1).padStart(6), at(list.map((r) => r.work), 0.5).toFixed(0).padStart(6), at(list.map((r) => r.work), 1).toFixed(0).padStart(6), ' ', Object.entries(whys).map(([k, n]) => `${k} ${n}`).join(', '));
  };
  console.log('rig, map             tries there  lies broke  off50 off95 sec50 orders95  ms50  ms95  msmax slice90 work50 workmax  missed because of');
  for (const rig of [...new Set(rows.map((r) => r.rig))]) {
    for (const map of [...new Set(rows.map((r) => r.map))]) line(`${rig} ${map}`, rows.filter((r) => r.rig === rig && r.map === map));
    line(`${rig} ALL`, rows.filter((r) => r.rig === rig));
  }
  const astray = rows.filter((r) => r.why && r.why !== 'time' && r.stops.length === 1 && r.end.length && Math.hypot(r.end[0] - r.x0, r.end[1] - r.y0) > 90 && Math.abs(r.end[0] - r.stops[0].x) > 170);
  console.log(`missed for another reason than time, and yet gone somewhere else: ${astray.length}`);
  console.log(`differ from the battle of all rigs: ${rows.filter((r) => r.apart === 'alone').length}, and ${rows.filter((r) => r.apart === 'met').length} more once another rig was near`);
  console.log(`differ from the rehearsal: ${rows.filter((r) => !r.same).length}; refused: ${rows.filter((r) => r.refused).map((r) => r.refused)}`);
  console.log(`reachSteps: ${at(results.map((r) => r.reach.all), 0.5).toFixed(0)} ms, worst slice ${at(results.map((r) => r.reach.worst), 1).toFixed(0)} ms, places ${at(results.map((r) => r.places), 0.5)}`);
  if (flag('list')) for (const r of rows.filter((q) => q.why || q.lies || !q.same || q.apart)) console.log(`${r.rig} ${r.map} seed ${r.seed} seat ${r.seat} from ${r.x0},${r.y0} to ${r.stops.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`).join(' ')}: ${r.why}${r.lies ? ' LIES' : ''}${r.same ? '' : ' DIFFERS'}${r.apart ? ` APART (${r.apart})` : ''}, ended ${r.end}, ${r.all.toFixed(0)} ms`);
}

if (isMainThread) await main();
else {
  const { measure } = await import(pathToFileURL(workerData.file).href);
  parentPort.on('message', (job) => {
    try { parentPort.postMessage(measure(job)); } catch (e) { parentPort.postMessage({ error: `${JSON.stringify(job)}: ${e.stack}` }); }
  });
}
