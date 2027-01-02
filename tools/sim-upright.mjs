// How often rigs end up on their side: driven off the ledges of all maps, and rolling down their slopes, with balancing and without.
// Usage: node tools/sim-upright.mjs [--per=8] (places per map and rig) [--gears=gyro,jets,legs] [--rigs=starter,tall,wide,grown,big,flyer]
//        [--list] (every rig that ends on its side) [--jobs=4]
// A ledge: 80 to 900 above the ground below, with room to run up; the rig drives until a second after it has left. A slope: 22 to 50 degrees;
// the rig starts leaning 38 degrees down the hill and turning on. "On its side" is more than 50 degrees from the slope and 45 from upright.
// A wreck has lost a quarter of its beams.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const entry = `
import { createMatch, finishCombat, giveLive, groundOf, standing, startCombat, stepCombat, fuelNow } from './src/sim/index';
import { RigDraft, bigRig, crawlerRig, layDown, towerRig } from './src/sim/presets';
import { startingRig } from './src/sim/build';
import { botPlan } from './src/bots/plan';
import { floorsOf } from './src/route/ways';
import { surfaceBelow } from './src/sim/terrain';
import { grounded, rigTilt } from './src/sim/physics';
import { hash3, makeRng, rngRange } from './src/sim/fixed';

const joined = (a, b) => ({ ...a, beams: [...a.beams, ...b.beams.filter((p) => !a.beams.some((q) => q.a === p.a && q.b === p.b))], parts: [...a.parts, ...b.parts] });
const first = () => startingRig(0, 40);
const RIGS = {
  starter: first,
  tall: () => { const t = towerRig(0, 0, 0, true, 8), s = first(); return { ...t, beams: [...t.beams, ...s.beams.slice(0, 2), ...s.beams.slice(9, 11)], parts: [...t.parts, ...s.parts.filter((p) => p.kind === 'wheel')] }; },
  wide: () => crawlerRig(0, 0, 0),
  // The largest rig of a bot match after five rounds.
  grown: (map) => { let s = createMatch({ map, seed: 11, seats: 2 }); for (let r = 1; r < 6 && !s.over; r++) { const c = startCombat(s, s.rigs.map((g) => (g.alive ? botPlan(s, g.seat, 'medium') : null))); while (!c.done) stepCombat(c); const n = finishCombat(c); if (n.over || n.rigs.filter((g) => g.alive).length < 2) break; s = n; } return s.rigs.filter((r) => r.alive).sort((a, b) => b.beams.length - a.beams.length)[0]; },
  big: () => bigRig(0, 0, 0),
  flyer: () => { const d = new RigDraft(0, 0, 0); for (const s of [-1, 1]) { d.beam(4 * s, 3, 8 * s, 1, 'steel').beam(4 * s, -1, 8 * s, 1, 'steel'); d.part(8 * s, 1, 'thruster', 90).part(4 * s, -1, 'tank').part(2 * s, -4, 'tank'); } return joined(first(), d.rig); },
};
const slopeAt = (t, x, y, half) => { const a = surfaceBelow(t, x - half, y - 60), b = surfaceBelow(t, x + half, y - 60); return a < 0 || b < 0 ? 0 : (Math.atan2(b - a, 2 * half) * 180) / Math.PI; };

export function run({ kind, gear, rig: name, map, auto, per }) {
  const out = { n: 0, side: 0, whole: 0, lay: 0, gone: 0, broke: 0, begun: 0, fuel: 1e9, list: [] };
  const base = createMatch({ map, seed: 11, seats: 2, live: true });
  Object.assign(base, { wind: 0, crates: [] });
  const t = groundOf(base), f = floorsOf(t), made = RIGS[name](map), rng = makeRng(hash3(5, map.length, kind.length)), seen = new Set();
  for (let k = 0; k < 60000 && out.n < per; k++) {
    const i = rngRange(rng, 0, f.x.length - 1), x = f.x[i], y = f.y[i];
    let dir = rngRange(rng, 0, 1) * 2 - 1, from = x;
    if (x < 300 || x > t.w * 2 - 300 || y > base.ruin.floor - 150 || seen.has(i + ' ' + dir)) continue;
    if (kind === 'ledge') {
      const low = f.brink[i] <= 10 ? surfaceBelow(t, x + dir * 90, y - 20) : -1;
      let ok = low - y >= 80 && low - y <= 900 && low <= base.ruin.floor - 40;
      for (let d = 20; d <= 220 && ok; d += 20) { const g = surfaceBelow(t, x - dir * d, y - 60 - d * 0.3); ok = g >= 0 && Math.abs(g - y) <= 20 + d * 0.35; }
      if (!ok) continue;
      from = x - dir * 120;
    } else {
      const slope = slopeAt(t, x, y, 60);
      if (Math.abs(slope) < 22 || Math.abs(slope) > 50 || f.room[i] < 300) continue;
      dir = slope > 0 ? 1 : -1;
    }
    const s = structuredClone(base), rig = { ...structuredClone(made), gear, seat: 0, alive: true, core: 1, credits: 0, outRound: 0, x: from, y: y - 80 };
    if (gear === 'gyro') delete rig.gear;
    const at = standing(s, rig, []);
    if (Math.abs(at.x - from) > 70 || Math.abs(at.y - y) > 330) continue;
    s.rigs[0] = { ...rig, ...at };
    seen.add(i + ' ' + dir);
    const c = startCombat(s, [auto ? null : { build: [], orders: [], auto: false }, null], { only: 0 }), w = c.world, r = c.rigOf[0], core = w.rigCore[r];
    const act = (a) => giveLive(c, { tick: c.tick, seat: 0, act: a });
    const start = w.jy[core];
    let end = kind === 'ledge' ? 700 : 420, fell = false, lay = 0, lies = false, state = 1, begun = 0, fuel = 1e9;
    if (kind === 'slope') {
      layDown(w, r, Math.round(slopeAt(t, x, y, 60) + dir * 38));
      const cx = w.jx[core], cy = w.jy[core];
      for (let j = w.rigJ0[r]; j < w.rigJ1[r]; j++) { w.jvx[j] = -dir * 2.2 * (w.jy[j] - cy - 30); w.jvy[j] = dir * 2.2 * (w.jx[j] - cx); }
    }
    while (c.tick < end && !c.done && w.rigAlive[r]) {
      if (kind === 'ledge') {
        if (c.tick === 30) act({ t: 'drive', dir });
        if (!fell && w.jy[core] > start + 50) { fell = true; end = c.tick + 420; }
        if (fell && c.tick === end - 360) act({ t: 'drive', dir: 0 });
      }
      stepCombat(c);
      const tilt = -rigTilt(w, r), slope = Math.max(-45, Math.min(45, slopeAt(w.terrain, w.jx[core], w.jy[core], 50)));
      lies = Math.abs(((tilt - slope + 540) % 360) - 180) > 50 && Math.abs(tilt) > 45 && grounded(w, r);
      if (lies) lay++;
      if (w.rigAuto[r] === 2 && state !== 2) begun++;
      state = w.rigAuto[r];
      fuel = Math.min(fuel, fuelNow(c, 0));
    }
    if (kind === 'ledge' && !fell) continue;
    out.n++;
    out.begun += begun;
    out.fuel = Math.min(out.fuel, fuel);
    if (!w.rigAlive[r] || w.rigOut[r]) { out.gone++; continue; }
    let broke = 0;
    for (let b = w.rigB0[r]; b < w.rigB1[r]; b++) broke += w.bBroken[b];
    broke /= w.rigB1[r] - w.rigB0[r];
    out.broke += broke;
    if (lay > 90) out.lay++;
    if (!lies) continue;
    out.side++;
    if (broke < 0.25) out.whole++;
    out.list.push(map + ' ' + Math.round(x) + ',' + y + ' to the ' + (dir > 0 ? 'right' : 'left') + ', ' + name + ', ' + gear + ': lies at ' + Math.round(w.jx[core]) + ',' + Math.round(w.jy[core]) + ', tilt ' + -rigTilt(w, r) + ', ' + Math.round(broke * 100) + '% broken, state ' + w.rigAuto[r]);
  }
  return out;
}
`;

if (!isMainThread) {
  const { run } = await import(pathToFileURL(workerData).href);
  parentPort.on('message', (job) => parentPort.postMessage({ job, out: run(job) }));
  parentPort.postMessage({});
} else {
  const args = process.argv.slice(2);
  const opt = (name, otherwise) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? otherwise;
  const jobs = [];
  for (const kind of ['ledge', 'slope']) for (const gear of opt('gears', 'gyro,jets,legs').split(',')) for (const rig of opt('rigs', 'starter,tall,wide,grown,big,flyer').split(',')) for (const map of opt('maps', 'terraces,shelf,quarry,longgorge,yard,hollow').split(',')) for (const auto of [false, true]) jobs.push({ kind, gear, rig, map, auto, per: Number(opt('per', '8')) });
  const done = [];
  const dir = mkdtempSync(join(tmpdir(), 'rrr-upright-'));
  try {
    const file = join(dir, 'upright.mjs');
    await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'warning' });
    await Promise.all(Array.from({ length: Number(opt('jobs', '4')) }, () => new Promise((resolve, reject) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: file });
      w.on('error', reject);
      w.on('message', (m) => { if (m.out) done.push(m); const job = jobs.shift(); if (job) w.postMessage(job); else { void w.terminate(); resolve(); } });
    })));
  } finally {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
  }
  const sum = (l, k) => l.reduce((a, d) => a + d.out[k], 0);
  const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`.padStart(6);
  const row = (name, of) => {
    const l = [false, true].map((auto) => done.filter((d) => d.job.auto === auto && of(d.job)));
    console.log(`  ${name.padEnd(16)} ${l.map((k) => `${String(sum(k, 'n')).padStart(4)} ${pct(sum(k, 'side'), sum(k, 'n'))} ${pct(sum(k, 'whole'), sum(k, 'n'))} ${pct(sum(k, 'lay'), sum(k, 'n'))} ${pct(sum(k, 'broke'), sum(k, 'n'))}`).join('   |')}   ${(sum(l[1], 'begun') / Math.max(1, sum(l[1], 'n'))).toFixed(2)}`);
  };
  console.log('                    without: rigs, on their side, of these not wrecks, lay for over 1.5 s, beams broken   |   with balancing: the same, how often it began');
  for (const kind of ['ledge', 'slope']) {
    console.log(kind === 'ledge' ? 'Driven off a ledge' : 'Rolling down a slope');
    for (const key of ['gear', 'rig', 'map']) for (const v of [...new Set(done.map((d) => d.job[key]))]) row(v, (j) => j.kind === kind && j[key] === v);
    row('all', (j) => j.kind === kind);
  }
  if (args.includes('--list')) for (const d of done) if (d.job.auto) for (const s of d.out.list) console.log(`  ${d.job.kind}: ${s}`);
}
