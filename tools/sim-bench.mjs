// Measures what the physics costs, on the code bundled the way the game ships it.
// Usage: node tools/sim-bench.mjs [runs=5]
// Prints: time to build each map, to rebuild the largest from 200 holes, the build-screen load test,
// and the fixed battle of src/sim/scenarios.ts (8 rigs of about 200 beams, shells, blasts, debris):
// mean, worst second and worst tick. Other programs disturb single timings, so the battle is run
// several times and each tick is taken at its fastest.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const runs = Number(process.argv[2]) || 5;

const entry = `
import { MAPS, mapById } from './src/sim/maps';
import { buildTerrain, surfaceBelow } from './src/sim/terrain';
import { makeRng, rngRange, rngFloat } from './src/sim/fixed';
import { restLoads, createWorld, addRig, step } from './src/sim/physics';
import { bigRig, towerRig, starterRig } from './src/sim/presets';
import { battle, summary } from './src/sim/scenarios';

const best = (n, fn) => { let b = Infinity; for (let i = 0; i < n; i++) { const t0 = performance.now(); fn(); b = Math.min(b, performance.now() - t0); } return b; };

export function run(runs) {
  const out = {};
  out.maps = MAPS.map((m) => ({ id: m.id, size: m.w + ' x ' + m.h, ms: best(3, () => buildTerrain(m, 7, [])) }));

  // 200 holes in the mix a long match leaves: mostly cannon and mortar sized, a howitzer crater every twelfth.
  const map = mapById('gorge');
  const base = buildTerrain(map, 5, []);
  const rng = makeRng(4);
  const shapes = ['blast', 'blast', 'blast', 'scoop', 'bore', 'slot'];
  const carves = [];
  for (let i = 0; i < 200; i++) {
    const x = rngRange(rng, 40, map.w - 40);
    let y = surfaceBelow(base, x, rngRange(rng, 0, map.h - 300));
    if (y < 0) y = map.h / 2;
    const shape = shapes[rngRange(rng, 0, 5)];
    const r = shape === 'slot' ? 4 : shape === 'bore' ? 7 : i % 12 === 0 ? 58 : rngRange(rng, 11, 44);
    const long = shape === 'slot' || shape === 'bore';
    const len = shape === 'slot' ? 420 : 70;
    const ux = rngFloat(rng) * 2 - 1;
    const uy = Math.sqrt(1 - ux * ux);
    carves.push({ shape, x, y: Math.round(y), r, x2: long ? Math.round(x + ux * len) : x, y2: long ? Math.round(y + uy * len) : Math.round(y), n: i * 31 });
  }
  out.rebuild200 = best(5, () => buildTerrain(map, 5, carves));

  const big = bigRig(0, 0, 0);
  for (let i = 0; i < 10; i++) restLoads(big);
  out.rest = { big: best(20, () => restLoads(big)), bigBeams: big.beams.length, tower: best(20, () => restLoads(towerRig(0, 0, 0, true))), starter: best(20, () => restLoads(starterRig(0, 0, 0))) };

  // The battle.
  let fastest = null;
  const worstSeconds = [];
  let result = null;
  let peak = { pairs: 0, shells: 0, pieces: 0 };
  for (let n = 0; n < runs; n++) {
    const b = battle();
    const times = new Float64Array(1200);
    for (let i = 0; i < 1200; i++) {
      const t0 = performance.now();
      b.tick();
      times[i] = performance.now() - t0;
      if (b.world.nPair > peak.pairs) peak.pairs = b.world.nPair;
      if (b.world.ns > peak.shells) peak.shells = b.world.ns;
      if (b.world.nroot > peak.pieces) peak.pieces = b.world.nroot;
    }
    const s = summary(b.world);
    if (result && result.hash !== s.hash) throw new Error('two runs gave different hashes: ' + result.hash + ' ' + s.hash);
    result = s;
    worstSeconds.push(worstSecond(times));
    if (!fastest) fastest = times;
    else for (let i = 0; i < 1200; i++) if (times[i] < fastest[i]) fastest[i] = times[i];
  }
  let sum = 0, worstTick = 0;
  for (let i = 0; i < 1200; i++) { sum += fastest[i]; if (fastest[i] > worstTick) worstTick = fastest[i]; }
  const sorted = Array.from(fastest).sort((a, b) => a - b);
  worstSeconds.sort((a, b) => a - b);
  out.battle = { result, peak, mean: sum / 1200, median: sorted[600], p99: sorted[1188], worstTick, worstSecond: worstSecond(fastest), worstSecondOfEachRun: worstSeconds };
  // The worst case for contact: the same eight rigs dropped on one heap on the largest map.
  let heapFastest = null;
  let heapPairs = 0;
  let heapBroken = 0;
  for (let n = 0; n < Math.min(runs, 3); n++) {
    const w = createWorld({ map: 'gorge', seed: 3 });
    for (let seat = 0; seat < 8; seat++) addRig(w, bigRig(seat, 2400 + (seat % 4) * 110, 1500 - Math.floor(seat / 4) * 230 - (seat % 4) * 20));
    const times = new Float64Array(600);
    for (let i = 0; i < 600; i++) {
      const t0 = performance.now();
      step(w);
      times[i] = performance.now() - t0;
      if (w.nPair > heapPairs) heapPairs = w.nPair;
    }
    heapBroken = 0;
    for (let b = 0; b < w.nb; b++) heapBroken += w.bBroken[b];
    if (!heapFastest) heapFastest = times;
    else for (let i = 0; i < 600; i++) if (times[i] < heapFastest[i]) heapFastest[i] = times[i];
  }
  let heapSum = 0;
  for (let i = 0; i < 600; i++) heapSum += heapFastest[i];
  out.heap = { mean: heapSum / 600, worstSecond: worstSecond(heapFastest), pairs: heapPairs, broken: heapBroken };
  return out;
}

function worstSecond(times) {
  let worst = 0, sum = 0;
  for (let i = 0; i < times.length; i++) {
    sum += times[i];
    if (i >= 60) sum -= times[i - 60];
    if (i >= 59 && sum / 60 > worst) worst = sum / 60;
  }
  return worst;
}
`;

const dir = mkdtempSync(join(tmpdir(), 'rrr-bench-'));
try {
  const file = join(dir, 'bench.mjs');
  await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'warning' });
  const { run } = await import(pathToFileURL(file).href);
  const r = run(runs);
  const ms = (v) => `${v.toFixed(2)} ms`;
  console.log(`Node ${process.version}`);
  console.log('\nBuilding the ground');
  for (const m of r.maps) console.log(`  ${m.id.padEnd(9)} ${m.size.padEnd(12)} ${ms(m.ms)}`);
  console.log(`  largest map rebuilt from 200 holes: ${ms(r.rebuild200)}   (limit 300 ms)`);
  console.log('\nBuild-screen load test (settle one rig alone, return the load of every beam)');
  console.log(`  rig of ${r.rest.bigBeams} beams ${ms(r.rest.big)}   tower ${ms(r.rest.tower)}   starter ${ms(r.rest.starter)}`);
  const b = r.battle;
  console.log(`\nThe fixed battle: 8 rigs, ${b.result.beams} beams, 1,200 ticks, ${runs} runs`);
  console.log(`  ${b.result.broken} beams snapped, ${b.result.carves} holes, at most ${b.peak.shells} shells, ${b.peak.pieces} pieces and ${b.peak.pairs} contact pairs at once`);
  console.log(`  per tick: mean ${ms(b.mean)}   median ${ms(b.median)}   99th percentile ${ms(b.p99)}   worst tick ${ms(b.worstTick)}`);
  console.log(`  worst second: ${ms(b.worstSecond)} per tick   (limit 3 ms; a phone is about four times slower and has 16 ms)`);
  console.log(`  worst second of each single run: ${b.worstSecondOfEachRun.map((v) => v.toFixed(2)).join(', ')} ms`);
  console.log(`  hash ${b.result.hash} (the same in all ${runs} runs)`);
  console.log(`\nWorst case for contact: the eight rigs dropped on one heap, 600 ticks`);
  console.log(`  mean ${ms(r.heap.mean)}   worst second ${ms(r.heap.worstSecond)} per tick   (${r.heap.pairs} contact pairs at most, ${r.heap.broken} beams snapped)`);
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
}
