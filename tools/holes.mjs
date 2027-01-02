// Measures how rigs get across holes in the ground. For every kind of shell: got across, how much time it cost
// against the same ground without a hole, and what held the rig that did not get across.
// Usage: node tools/holes.mjs [--tries=16] [--wheels=bigwheel] [--engine=0..3] [--tread=0..3] [--rigs=starter,crawler,tower,big]
//        [--hold] (the gyro keeps the rig upright) [--steps] (the table of the tuning: speed, steepest climb, holes crossed)
//        [--matches=8] (also on the ground that bot matches leave after 3 and after 6 rounds, 1500 units of it)
//        [--ground=file] (keeps that ground in a file, or takes it from there) [--root=folder] (other sources, to compare)
//        [--jobs=6] [--why] (lists every try that failed)
// A hole is made by a real shell from above. "Across": 150 units beyond the hole within twelve seconds.
import { build } from 'esbuild';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');

const entry = `
import { DIRT, PARTS, ROCK, SHELLS, shellIndex } from './src/sim/constants';
import { cosDeg, makeRng, rngFloat, rngRange, sinDeg } from './src/sim/fixed';
import { startingRig } from './src/sim/build';
import { F_DEAD, F_DEBRIS, F_WHEEL, addRig, createWorld, launch, leanTo, rigTilt, setControls, step } from './src/sim/physics';
import { bigRig, crawlerRig, layDown, towerRig } from './src/sim/presets';
import { buildTerrain, density, surfaceBelow } from './src/sim/terrain';
import { mapById } from './src/sim/maps';
import { combatDone, createMatch, finishCombat, giveLive, groundOf, startCombat, stepCombat } from './src/sim/index';
import { findPlace, shapeOf } from './src/sim/place';
import { botPlan } from './src/bots/plan';
import { LiveBot } from './src/bots/live';

const MAKE = {
  starter: () => startingRig(0, 40),
  crawler: () => crawlerRig(0, 0, 0),
  // The braced tower, on the wheels of the starting rig.
  tower: () => { const t = towerRig(0, 0, 0, true, 8), s = startingRig(0, 40); return { ...t, beams: [...t.beams, ...s.beams.slice(0, 2), ...s.beams.slice(9, 11)], parts: [...t.parts, ...s.parts.filter((p) => p.kind === 'wheel')] }; },
  big: () => bigRig(0, 0, 0),
};
function rigFor(name, fit) {
  const rig = MAKE[name]();
  rig.parts = rig.parts.map((p) => (p.kind === 'wheel' && fit.wheels ? { ...p, kind: fit.wheels } : { ...p }));
  if (fit.engine) rig.engine = fit.engine;
  if (fit.tread) rig.tread = fit.tread;
  if (fit.gear) rig.gear = fit.gear;
  return rig;
}

const W = 1700, MID = 850, RUN = 150;
function groundFor(mat, slope) {
  // (Slope in degrees, going up to the right above 0.)
  const rise = (sinDeg(slope) / cosDeg(slope)) * W;
  const y0 = 700 + Math.max(0, rise), y1 = y0 - rise;
  const h = 1100 + Math.abs(rise);
  return buildTerrain({ id: 'x', name: '', w: W, h, ruin: 'none', starts: [], pieces: [{ mat: mat === 'rock' ? ROCK : DIRT, top: [0, y0, W, y1], bottom: [0, h, W, h], rough: 0, skin: 0 }] }, 1, []);
}
/** A shell of this kind comes down at x, at an angle as in play. */
function hit(w, rng, kind, x) {
  const y = surfaceBelow(w.terrain, x, 5);
  const shot = (k, off, angle) => {
    const s = shellIndex(k);
    const speed = 520;
    const dx = cosDeg(angle), dy = -sinDeg(angle);
    launch(w, s, x + off - dx * 50, y - 6 - dy * 50, dx * speed, dy * speed, -1, 0);
  };
  const steep = k => (k === 'rail' ? rngRange(rng, 6, 20) : rngRange(rng, 40, 80));
  const from = (rngFloat(rng) < 0.5 ? -1 : 1);
  const angle = (e) => (from > 0 ? -e : 180 + e);
  if (kind === 'pellet') { const e = steep(kind); for (let k = -3; k <= 3; k++) shot('pellet', k * rngRange(rng, 3, 9), angle(e + k * 3)); }
  else if (kind === 'bomblet') { for (let k = 0; k < 6; k++) shot('bomblet', (k - 2.5) * rngRange(rng, 14, 26), angle(steep(kind))); }
  else shot(kind, 0, angle(steep(kind)));
}
/** Lays a rig on a slope. (Straight up a round wheel is nearer to a steep slope than its radius: it is lifted clear.) */
function layOn(w, slope) {
  layDown(w, 0, -slope);
  let r = 0;
  for (let j = 0; j < w.nj; j++) r = Math.max(r, w.jr[j]);
  const up = r * (1 / cosDeg(slope) - 1);
  for (let j = 0; j < w.nj; j++) { w.jy[j] -= up; w.jpy[j] -= up; w.jsy[j] -= up; }
}
const settle = (w, n) => { for (let i = 0; i < n; i++) step(w); };

/** What holds a rig that does not get on. */
function why(w) {
  if (Math.abs(rigTilt(w, 0)) > 65) return 'tipped';
  const t = w.terrain;
  const root = w.jBody[w.rigCore[0]];
  let belly = 0, wheels = 0, on = 0, wall = 0;
  for (let j = w.rigJ0[0]; j < w.rigJ1[0]; j++) {
    if (w.jFlags[j] & (F_DEAD | F_DEBRIS)) continue;
    const wheel = (w.jFlags[j] & F_WHEEL) !== 0;
    if (wheel) wheels++;
    let deep = 0, nx = 0, ny = 0;
    for (let a = 0; a < 360; a += 15) {
      const v = density(t, w.jx[j] + cosDeg(a) * (w.jr[j] + 0.7), w.jy[j] + sinDeg(a) * (w.jr[j] + 0.7)) - 9;
      if (v > 0) { deep++; nx += cosDeg(a) * v; ny += sinDeg(a) * v; if (wheel && v > 0 && Math.abs(cosDeg(a)) > 0.82 && cosDeg(a) * (w.rigDrive[0] || 1) > 0) wall = 1; }
    }
    if (deep > 0) { if (wheel) on++; else belly++; }
  }
  for (let s = 0; s < w.ns2; s++) {
    const b = w.sBeam[s];
    if (w.bBroken[b] || w.jBody[w.bA[b]] !== root) continue;
    const f = w.sT[s];
    if (density(t, w.jx[w.bA[b]] * (1 - f) + w.jx[w.bB[b]] * f, w.jy[w.bA[b]] * (1 - f) + w.jy[w.bB[b]] * f + 2.2) > 12.5) belly++;
  }
  if (belly > 0) return on < wheels ? 'belly' : wall ? 'belly+wall' : 'belly+grip';
  return wall ? 'wall' : 'grip';
}

const snapped = (w) => { let n = 0; for (let b = 0; b < w.nb; b++) n += w.bBroken[b]; return n; };

/** Drives a rig from RUN before the first hole to RUN behind the last; ticks it took, or -1 and what held it. */
export function cross(job) {
  const { rig: name, fit, mat, slope, holes, seed, hold } = job;
  const rng = makeRng(seed * 7919 + 13);
  const w = createWorld({ terrain: groundFor(mat, slope), seed });
  let first = MID, last = MID;
  if (holes.length > 0) {
    let x = MID - (holes.length > 2 ? 250 : 0);
    first = x;
    for (const k of holes) { hit(w, rng, k, x); settle(w, 40); last = x; x += holes.length > 2 ? rngRange(rng, 60, 130) : rngRange(rng, 18, 60); }
  }
  settle(w, 30);
  const rig = rigFor(name, fit);
  const start = first - 330;
  addRig(w, { ...rig, x: start, y: surfaceBelow(w.terrain, start, 5) - 60 });
  layOn(w, slope);
  if (hold) leanTo(w, 0, 0);
  settle(w, 40);
  setControls(w, 0, 1, false);
  const core = w.rigCore[0];
  const whole = snapped(w);
  let from = -1;
  const out = { from: 0, ticks: -1, why: '', broke: 0, still: 0 };
  for (let i = 0; i < 60 * 30; i++) {
    step(w);
    const x = w.jx[core];
    if (from < 0 && x > first - RUN) from = i;
    if (x > last + RUN) { out.ticks = i - from; break; }
    if (from >= 0 && i - from > 720 + (last - first) * 1.2) break;
  }
  out.broke = snapped(w) - whole;
  if (out.ticks < 0) { out.why = from < 0 ? 'never there (' + why(w) + ')' : why(w); out.at = Math.round(w.jx[core] - first); }
  return out;
}

/** Speed on the flat after three seconds, and the steepest slope (in steps of 2 degrees) it climbs 300 units of, from standing. */
export function able(job) {
  const flat = createWorld({ terrain: groundFor('dirt', 0) });
  addRig(flat, { ...rigFor(job.rig, job.fit), x: 200, y: 600 });
  layDown(flat, 0, 0);
  settle(flat, 40);
  setControls(flat, 0, 1, false);
  settle(flat, 180);
  const x = flat.jx[flat.rigCore[0]];
  settle(flat, 120);
  const speed = (flat.jx[flat.rigCore[0]] - x) / 2;
  let steepest = 0;
  for (let slope = 20; slope <= 78; slope += 2) {
    const w = createWorld({ terrain: groundFor('dirt', slope) });
    addRig(w, { ...rigFor(job.rig, job.fit), x: 400, y: surfaceBelow(w.terrain, 400, 5) - 60 });
    layOn(w, slope);
    // The gyro holds it along the slope: what is asked for here is grip and pull, not whether it falls over backwards.
    leanTo(w, 0, -slope);
    setControls(w, 0, 1, false);
    const x0 = w.jx[w.rigCore[0]];
    settle(w, 480);
    if ((w.jx[w.rigCore[0]] - x0) / cosDeg(slope) < 200) break;
    steepest = slope;
  }
  return { speed, steepest };
}

/** The holes of a bot match after 3 and after 6 rounds, and where rigs stood then. */
export function played(job) {
  let s = createMatch({ map: job.map, seed: job.seed, seats: 4, live: job.seed % 2 === 0 });
  const out = [];
  for (let r = 1; r <= 6 && !s.over; r++) {
    const c = startCombat(s, s.rigs.map((x) => (x.alive ? botPlan(s, x.seat, 'medium') : null)));
    const bots = s.live ? s.rigs.map((x) => (x.alive ? new LiveBot(x.seat, 'medium') : null)) : [];
    while (!combatDone(c)) {
      for (const b of bots) if (b) for (const act of b.think(c)) giveLive(c, { tick: c.tick, seat: b.seat, act });
      stepCombat(c);
    }
    s = finishCombat(c);
    if (r === 3 || r === 6) out.push({ map: s.map, seed: s.seed, round: r, carves: s.carves, at: s.rigs.filter((x) => x.alive).map((x) => ({ x: x.x, y: x.y })) });
  }
  return out;
}

/** Drives over the ground of a match, both ways from where a rig stood, and over the same ground without its holes. */
export function roam(job) {
  const map = mapById(job.ground.map);
  const drive = (carves, place, dir) => {
    const w = createWorld({ terrain: buildTerrain(map, job.ground.seed, carves) });
    addRig(w, { ...rigFor(job.rig, job.fit), x: place.x, y: place.y });
    if (job.hold) leanTo(w, 0, 0);
    settle(w, 40);
    setControls(w, 0, dir, false);
    const core = w.rigCore[0];
    const x0 = w.jx[core];
    let far = 0, held = 0, at = 0;
    for (let i = 0; i < 60 * 16 && far < 1500 && w.rigAlive[0]; i++) {
      step(w);
      const x = (w.jx[core] - x0) * dir;
      if (x > far + 2) { far = x; at = i; } else if (i - at > 60) held++;
    }
    return { far: Math.min(1500, far), held, dead: !w.rigAlive[0], why: far >= 1500 ? '' : why(w) };
  };
  const shape = shapeOf({ ...rigFor(job.rig, job.fit), seat: 0 });
  const whole = buildTerrain(map, job.ground.seed, []), shot = buildTerrain(map, job.ground.seed, job.ground.carves);
  const a = findPlace(shot, shape, job.at.x, job.at.y, []), b = findPlace(whole, shape, job.at.x, job.at.y, []);
  if (!a || !b) return null;
  return [-1, 1].map((dir) => ({ shot: drive(job.ground.carves, a, dir), whole: drive([], b, dir) }));
}
`;

const args = process.argv.slice(2);
const opt = (name, otherwise) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? otherwise;
const pct = (a, b) => (b > 0 ? `${Math.round((100 * a) / b)}%` : '-');
const median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? 0;
const most = (l) => { const n = new Map(); for (const x of l) n.set(x, (n.get(x) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '); };

async function main() {
  const tries = Number(opt('tries', '16'));
  const fit = { ...(opt('wheels', '') ? { wheels: opt('wheels', '') } : {}), engine: Number(opt('engine', '0')), tread: Number(opt('tread', '0')) };
  const rigs = opt('rigs', 'starter,crawler,tower,big').split(',');
  const hold = args.includes('--hold');
  const cores = Number(opt('jobs', '6'));
  const matches = Number(opt('matches', '0'));
  const root = resolve(opt('root', here));
  const dir = mkdtempSync(join(tmpdir(), 'rrr-holes-'));
  try {
    const file = join(dir, 'holes.mjs');
    await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'warning' });
    const all = (jobs) => new Promise((done, failed) => {
      const out = new Array(jobs.length);
      let next = 0, open = 0;
      for (let k = 0; k < Math.min(cores, jobs.length); k++) {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { file } });
        open++;
        let mine = -1;
        w.on('error', failed);
        w.on('message', (m) => {
          if (m.error) { failed(new Error(m.error)); return; }
          if (mine >= 0) out[mine] = m.result;
          mine = next++;
          if (mine < jobs.length) w.postMessage(jobs[mine]);
          else { w.terminate(); if (--open === 0) done(out); }
        });
      }
    });

    if (args.includes('--steps')) { await steps(all, tries); return; }
    const SINGLE = ['none', 'pellet', 'bomblet', 'cannon', 'mortar', 'drill', 'howitzer', 'rail'];
    const cases = [];
    for (const mat of ['dirt', 'rock']) {
      for (const [ground, slope] of [['flat', 0], ['up 20', 20], ['down 20', -20]]) for (const k of SINGLE) cases.push({ mat, ground, slope, name: k, holes: k === 'none' ? [] : [k] });
      for (const k of ['cannon', 'mortar', 'howitzer']) cases.push({ mat, ground: 'flat', slope: 0, name: `2 ${k}`, holes: [k, k] });
      cases.push({ mat, ground: 'flat', slope: 0, name: 'field', holes: null });
    }
    const KINDS = ['cannon', 'cannon', 'cannon', 'pellet', 'bomblet', 'mortar', 'mortar', 'drill', 'howitzer'];
    const jobs = [];
    for (const rig of rigs) {
      for (const c of cases) {
        for (let seed = 1; seed <= (c.name === 'none' ? 1 : tries); seed++) {
          const holes = c.holes ?? Array.from({ length: 6 }, (_, i) => KINDS[(seed * 31 + i * i * 7 + i * 3) % KINDS.length]);
          jobs.push({ what: 'cross', rig, fit, mat: c.mat, slope: c.slope, holes, seed, hold, group: c });
        }
      }
    }
    const t0 = performance.now();
    const got = await all(jobs);
    console.log(`${fit.wheels ?? 'wheel'}, engine ${fit.engine}, tread ${fit.tread}${hold ? ', gyro holds it upright' : ''}; ${tries} tries each; ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    console.log('Each field: got across, and the time it cost them against no hole (median, one in ten more than).');
    const names = ['pellet', 'bomblet', 'cannon', '2 cannon', 'mortar', '2 mortar', 'drill', 'rail', 'howitzer', '2 howitzer', 'field'];
    console.log(`${''.padEnd(24)}${names.map((n) => n.padStart(15)).join('')}`);
    const small = { n: 0, ok: 0, quick: 0 };
    for (const rig of rigs) {
      for (const mat of ['dirt', 'rock']) {
        for (const ground of ['flat', 'up 20', 'down 20']) {
          const of = (n) => jobs.map((j, i) => ({ j, r: got[i] })).filter(({ j }) => j.rig === rig && j.group.mat === mat && j.group.ground === ground && j.group.name === n);
          const free = of('none')[0]?.r.ticks ?? -1;
          const cells = names.map((n) => {
            const l = of(n);
            if (l.length === 0) return ''.padStart(15);
            const ok = l.filter(({ r }) => r.ticks >= 0).map(({ j, r }) => (r.ticks - free * (n === 'field' || n.startsWith('2') ? 1 : 1)) / 60).sort((a, b) => a - b);
            if (rig === 'starter' && ['pellet', 'bomblet', 'cannon', 'rail'].includes(n)) { small.n += l.length; small.ok += ok.length; small.quick += ok.filter((x) => x < 1).length; }
            return `${pct(ok.length, l.length)} ${free < 0 ? '?' : median(ok).toFixed(1)}/${(ok[Math.floor(ok.length * 0.9)] ?? 0).toFixed(1)}`.padStart(15);
          });
          console.log(`${rig.padEnd(8)} ${mat} ${ground.padEnd(8)}${cells.join('')}${free < 0 ? '  (does not even get there without a hole)' : ''}`);
        }
      }
    }
    const bad = jobs.map((j, i) => ({ j, r: got[i] })).filter(({ r }) => r.ticks < 0);
    console.log(`Starter over small holes (cannon, scattergun, bomblets, railgun), all grounds: across ${pct(small.ok, small.n)}, in less than a second more ${pct(small.quick, small.n)}`);
    for (const rig of rigs) console.log(`  held ${rig}: ${most(bad.filter(({ j }) => j.rig === rig).map(({ r }) => r.why))}`);
    console.log(`  held in: ${most(bad.map(({ j }) => j.group.name))}`);
    console.log(`  beams snapped on the way: ${got.reduce((a, r) => a + r.broke, 0)}`);
    if (args.includes('--why')) for (const { j, r } of bad) console.log(`    ${j.rig} ${j.mat} ${j.group.ground} ${j.holes.join('+')} seed ${j.seed}: ${r.why} at ${r.at}`);

    if (matches > 0) await roaming(all, rigs, fit, hold, matches);
  } finally {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
  }
}

async function roaming(all, rigs, fit, hold, matches) {
  const file = opt('ground', '');
  let grounds;
  if (file && existsSync(file)) grounds = JSON.parse(readFileSync(file, 'utf8'));
  else {
    const maps = ['terraces', 'shelf', 'quarry', 'longgorge', 'yard', 'hollow'];
    grounds = (await all(Array.from({ length: matches }, (_, i) => ({ what: 'played', map: maps[i % maps.length], seed: 500 + i })))).flat();
    if (file) writeFileSync(file, JSON.stringify(grounds));
  }
  const jobs = [];
  for (const rig of rigs) for (const ground of grounds) for (const at of ground.at.slice(0, 3)) jobs.push({ what: 'roam', rig, fit, hold, ground, at });
  const got = await all(jobs);
  console.log('\nGround of real matches: 16 seconds of driving each way from where rigs stood, at most 1500 units, against the same ground without its holes');
  for (const rig of rigs) {
    for (const round of [3, 6]) {
      const l = got.filter((r, i) => r && jobs[i].rig === rig && jobs[i].ground.round === round).flat();
      const mean = (f) => l.reduce((a, x) => a + f(x), 0) / Math.max(1, l.length);
      const worse = l.filter((x) => x.shot.far < x.whole.far * 0.8 - 20);
      console.log(`  ${rig.padEnd(8)} after round ${round}: ${mean((x) => x.shot.far).toFixed(0)} units (whole ground ${mean((x) => x.whole.far).toFixed(0)}); held up by holes in ${pct(worse.length, l.length)} of ${l.length} (${most(worse.map((x) => x.shot.why))}); fell off ${l.filter((x) => x.shot.dead).length}`);
    }
  }
}

/** What each step of the engine and the tread, and each kind of wheel, is good for. */
async function steps(all, tries) {
  const fits = [];
  for (const wheels of opt('wheels', 'wheel,bigwheel,giantwheel,track').split(',')) for (const [engine, tread] of [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [0, 2], [0, 3], [3, 3]]) fits.push({ wheels, engine, tread });
  const holes = [['cannon'], ['cannon', 'cannon'], ['mortar'], ['mortar', 'mortar'], ['drill'], ['drill', 'drill'], ['howitzer'], ['howitzer', 'howitzer'], ['mortar', 'cannon', 'drill', 'mortar', 'bomblet', 'mortar']].map((h) => ({ h, slope: 0 }));
  holes.push({ h: ['cannon'], slope: 20 }, { h: ['mortar'], slope: 20 });
  for (const rig of opt('rigs', 'starter').split(',')) await stepsOf(all, tries, fits, holes, rig);
}

async function stepsOf(all, tries, fits, holes, rig) {
  const jobs = [];
  for (const fit of fits) {
    jobs.push({ what: 'able', rig, fit });
    for (const { h, slope } of holes) for (let seed = 1; seed <= tries; seed++) jobs.push({ what: 'cross', rig, fit, mat: seed % 2 ? 'dirt' : 'rock', slope, holes: h, seed, hold: args.includes('--hold') });
  }
  const got = await all(jobs);
  console.log(`${rig}: speed on the flat, steepest climb, holes crossed (half dirt, half rock, ${tries} tries)`);
  console.log(`${'wheel'.padEnd(11)} engine tread  speed  climb  ${holes.map(({ h, slope }) => `${h.length > 2 ? 'field' : `${h.length > 1 ? '2 ' : ''}${h[0]}`}${slope ? ' up' : ''}`.padStart(11)).join('')}`);
  let i = 0;
  for (const fit of fits) {
    const a = got[i++];
    const cells = holes.map(() => { let n = 0; for (let k = 0; k < tries; k++) if (got[i++].ticks >= 0) n++; return pct(n, tries).padStart(11); });
    console.log(`${fit.wheels.padEnd(11)} ${String(fit.engine).padStart(4)} ${String(fit.tread).padStart(6)} ${a.speed.toFixed(0).padStart(7)} ${String(a.steepest).padStart(5)}  ${cells.join('')}`);
  }
}

if (!isMainThread) {
  const game = await import(pathToFileURL(workerData.file).href);
  parentPort.on('message', (job) => {
    try { parentPort.postMessage({ result: game[job.what](job) }); }
    catch (e) { parentPort.postMessage({ error: String(e?.stack ?? e) }); }
  });
  parentPort.postMessage({ ready: true });
} else await main();
