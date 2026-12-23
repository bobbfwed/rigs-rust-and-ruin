// Plays many bot matches, on several processor cores at once, and prints what matters for the balance.
// Usage: node tools/match.mjs [matches=200] [--seats=2,4,8] [--maps=terraces,shelf,quarry,longgorge]
//        [--level=medium|easy|hard|mix] [--seed=1] [--jobs=N] [--fuzz=N]
// Matches are spread evenly over the maps and the numbers of players, and the same seed gives the same
// matches. --fuzz=N instead plays N short matches with random legal and illegal plans and checks every
// state (tests do the same with fewer).
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// What runs in the workers, bundled from the sources.
const entry = `
import { PARTS, SHELLS, applyBuild, createMatch, finishCombat, mapById, startCombat, stepCombat, rigWorth, partIndex, seesNow } from './src/sim/index';
import { botPlan } from './src/bots/simple';
import { fuzzMatch } from './src/sim/fuzz';

// Whether the place where a rig was seen lies within the sight of the viewer at the end of the battle.
const seen = (c, v, k) => { const j = c.world.rigCore[c.rigOf[v]]; const dx = c.world.jx[j] - k.x, dy = c.world.jy[j] - k.y; return dx * dx + dy * dy < c.range[v] * c.range[v]; };
const LEVELS = ['easy', 'medium', 'hard'];
export const fuzz = (job) => fuzzMatch(job.seed, job.map, job.seats, job.rounds);

export function play(job) {
  const t0 = performance.now();
  let s = createMatch({ map: job.map, seed: job.seed, seats: job.seats });
  const byX = s.rigs.map((r) => r.seat).sort((a, b) => s.rigs[a].x - s.rigs[b].x);
  const levels = s.rigs.map((r) => job.level === 'mix' ? LEVELS[(r.seat + job.seed) % 3] : job.level);
  const out = { rounds: 0, outs: [], winner: -1, winnerStart: -1, winnerLevel: '', dealt: {}, guns: {}, gunsOf: s.rigs.map(() => ({})), beams: [], worth: [], credits: [], idle: 0, plans: 0, noShot: 0, ticks: 0, botMs: 0, stepMs: 0, met: 0, hurt: 0, crates: 0 };
  while (!s.over) {
    const b0 = performance.now();
    const plans = s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, levels[r.seat]) : null));
    out.botMs += performance.now() - b0;
    const c0 = performance.now();
    const c = startCombat(s, plans);
    let beams = 0, worth = 0, n = 0;
    c.rigs.forEach((rig, seat) => {
      if (!rig) return;
      n++;
      out.plans++;
      if (plans[seat].build.length === 0 && plans[seat].orders.length === 0) out.idle++;
      if (!plans[seat].orders.some((o) => o.t === 'fire')) out.noShot++;
      beams += rig.beams.length;
      worth += rigWorth(rig);
      for (const p of rig.parts) {
        out.guns[p.kind] = (out.guns[p.kind] ?? 0) + 1;
        out.gunsOf[seat][p.kind] = (out.gunsOf[seat][p.kind] ?? 0) + 1;
      }
    });
    out.beams.push(beams / n);
    out.worth.push(worth / n);
    while (!c.done) stepCombat(c);
    out.ticks += c.tick;
    SHELLS.forEach((row, i) => { if (c.world.dealtBy[i] > 0) out.dealt[row.id] = (out.dealt[row.id] ?? 0) + c.world.dealtBy[i]; });
    out.dealt.crash = (out.dealt.crash ?? 0) + c.world.dealtBy[SHELLS.length];
    const next = finishCombat(c);
    out.stepMs += performance.now() - c0;
    next.rigs.forEach((r, i) => { if (s.rigs[i].alive && !r.alive) out.outs.push({ round: s.round, how: r.out.how, self: r.out.by === i }); });
    out.rounds++;
    if (!out.met && c.known.some((row, v) => c.rigs[v] && row.some((k, o) => c.rigs[o] && k && k.round === s.round && seen(c, v, k)))) out.met = out.rounds;
    if (!out.hurt && next.rigs.some((r) => r.damageDealt > 0)) out.hurt = out.rounds;
    out.crates += next.rigs.reduce((a, r) => a + (r.earned?.crates > 0 ? 1 : 0), 0);
    s = next;
  }
  out.winner = s.winner;
  out.winnerStart = s.winner < 0 ? -1 : byX.indexOf(s.winner);
  out.winnerLevel = s.winner < 0 ? '' : levels[s.winner];
  out.holes = s.carves.length;
  out.ms = performance.now() - t0;
  return out;
}
`;

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, otherwise) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? otherwise;
  const matches = Number(args.find((a) => /^\d+$/.test(a))) || 200;
  const maps = opt('maps', 'terraces,shelf,quarry,longgorge').split(',');
  const seats = opt('seats', '2,4,8').split(',').map(Number);
  const seed = Number(opt('seed', '1'));
  const level = opt('level', 'medium');
  const fuzz = Number(opt('fuzz', '0'));
  const cores = Number(opt('jobs', String(Math.max(1, cpus().length - 1))));
  const jobs = [];
  for (let i = 0; i < (fuzz || matches); i++) {
    const n = seats[i % seats.length];
    const map = maps[Math.floor(i / seats.length) % maps.length];
    jobs.push(fuzz ? { fuzz: true, map, seats: n, seed: seed * 100003 + i, rounds: 4 } : { map, seats: n, seed: seed * 100003 + i, level });
  }
  // The long ones first, so that no core is left with one at the end.
  jobs.sort((a, b) => b.seats - a.seats);

  const dir = mkdtempSync(join(tmpdir(), 'rrr-match-'));
  const started = performance.now();
  const done = [];
  const failed = [];
  try {
    const file = join(dir, 'match.mjs');
    await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'warning' });
    await new Promise((resolve, reject) => {
      let open = 0;
      const total = jobs.length;
      for (let k = 0; k < Math.min(cores, total); k++) {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { file } });
        open++;
        w.on('error', reject);
        w.on('message', (m) => {
          if (m.error) failed.push(m);
          else if (m.result) done.push(m);
          const job = jobs.shift();
          if (job) w.postMessage(job);
          else { w.terminate(); if (--open === 0) resolve(); }
        });
      }
    });
  } finally {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
  }
  const wall = (performance.now() - started) / 1000;
  for (const f of failed.slice(0, 5)) console.log(`FAILED ${JSON.stringify(f.job)}\n${f.error}`);
  if (fuzz) {
    const sum = done.reduce((a, d) => a + d.result.battles, 0);
    console.log(`${done.length} random matches, ${sum} battles, ${failed.length} failed, ${wall.toFixed(0)} s on ${cores} cores`);
  } else report(done, wall, cores, failed.length);
  if (failed.length > 0) process.exitCode = 1;
}

const pct = (a, b) => (b > 0 ? `${((100 * a) / b).toFixed(1)}%` : '-');
const median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? 0;
const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);

function report(done, wall, cores, failed) {
  const groups = [['all', done]];
  for (const n of [...new Set(done.map((d) => d.job.seats))].sort((a, b) => a - b)) groups.push([`${n} players`, done.filter((d) => d.job.seats === n)]);
  for (const m of [...new Set(done.map((d) => d.job.map))]) groups.push([m, done.filter((d) => d.job.map === m)]);
  console.log(`${done.length} matches (${failed} failed) in ${wall.toFixed(0)} s on ${cores} cores`);
  console.log('\n             matches  rounds: median (10% to 90%)  outs in round 1-2  draws   s per match (bots)');
  for (const [name, l] of groups) {
    const rounds = l.map((d) => d.result.rounds).sort((a, b) => a - b);
    const early = l.filter((d) => d.result.outs.some((o) => o.round <= 2)).length;
    console.log(`  ${name.padEnd(11)} ${String(l.length).padStart(5)}   ${String(median(rounds)).padStart(6)}  (${rounds[Math.floor(l.length * 0.1)]} to ${rounds[Math.floor(l.length * 0.9)]})`.padEnd(50)
      + `${pct(early, l.length).padStart(8)}   ${pct(l.filter((d) => d.result.winner < 0).length, l.length).padStart(9)}   ${(mean(l.map((d) => d.result.ms)) / 1000).toFixed(1)} (${(mean(l.map((d) => d.result.botMs)) / 1000).toFixed(1)})`);
  }
  const outs = done.flatMap((d) => d.result.outs);
  const causes = ['shot', 'crash', 'ruin', 'fall'].map((h) => `${h} ${pct(outs.filter((o) => o.how === h).length, outs.length)}`);
  console.log(`\nKnocked out by: ${causes.join(', ')} (own shot ${pct(outs.filter((o) => o.self).length, outs.length)})`);
  const early = outs.filter((o) => o.round <= 2);
  if (early.length > 0) console.log(`  in rounds 1 and 2: ${['shot', 'crash', 'ruin', 'fall'].map((h) => `${h} ${early.filter((o) => o.how === h).length}`).join(', ')}`);
  const perRound = [];
  for (let r = 0; r < 15; r++) {
    const l = done.filter((d) => d.result.beams.length > r);
    if (l.length === 0) break;
    perRound.push(`${r + 1}: ${mean(l.map((d) => d.result.beams[r])).toFixed(0)} / ${mean(l.map((d) => d.result.worth[r])).toFixed(0)} / ${outs.filter((o) => o.round === r + 1).length}`);
  }
  console.log(`\nPer round: beams per rig / worth / knock-outs\n  ${perRound.join('   ')}`);
  const plans = done.reduce((a, d) => a + d.result.plans, 0);
  console.log(`Plans: ${plans}, empty ${done.reduce((a, d) => a + d.result.idle, 0)}, without a shot ${pct(done.reduce((a, d) => a + d.result.noShot, 0), plans)}; holes per match ${mean(done.map((d) => d.result.holes)).toFixed(0)}; seconds per battle ${(done.reduce((a, d) => a + d.result.ticks, 0) / done.reduce((a, d) => a + d.result.rounds, 0) / 60).toFixed(1)}`);

  for (const n of [...new Set(done.map((d) => d.job.seats))].sort((a, b) => a - b)) {
    const l = done.filter((d) => d.job.seats === n && d.result.winner >= 0);
    const count = (f) => Array.from({ length: n }, (_, i) => l.filter((d) => f(d) === i).length).join(' ');
    console.log(`Wins with ${n} players: by seat ${count((d) => d.result.winner)};  by start from left to right ${count((d) => d.result.winnerStart)}`);
  }
  for (const n of [...new Set(done.map((d) => d.job.seats))].sort((a, b) => a - b)) {
    const l = done.filter((d) => d.job.seats === n);
    const by = (f, k) => pct(l.filter((d) => d.result[f] > 0 && d.result[f] <= k).length, l.length);
    console.log(`First meeting with ${n} players: somebody in sight by round 1 ${by("met", 1)}, 2 ${by("met", 2)}, 3 ${by("met", 3)}; first damage by round 2 ${by("hurt", 2)}, 3 ${by("hurt", 3)}, 4 ${by("hurt", 4)}; crates taken per match ${mean(l.map((d) => d.result.crates)).toFixed(1)}`);
  }
  const levels = [...new Set(done.map((d) => d.result.winnerLevel).filter(Boolean))];
  if (levels.length > 1) console.log(`Wins by level: ${levels.sort().map((v) => `${v} ${done.filter((d) => d.result.winnerLevel === v).length}`).join(', ')}`);

  // Weapons: what they do, and whether those who win have more of them than their share.
  const family = { cannon: ['cannon'], scatter: ['pellet'], mortar: ['mortar'], drill: ['drill'], cluster: ['cluster', 'bomblet'], railgun: ['rail'], howitzer: ['howitzer'], emp: ['emp'], flak: [], dome: [], repair: [], thruster: [], wheel: [] };
  const sum = (f) => done.reduce((a, d) => a + f(d), 0);
  const total = sum((d) => Object.values(d.result.dealt).reduce((a, b) => a + b, 0));
  let winGuns = 0;
  let allGuns = 0;
  const rows = Object.entries(family).map(([kind, shells]) => {
    const used = sum((d) => d.result.guns[kind] ?? 0);
    const won = sum((d) => (d.result.winner >= 0 ? d.result.gunsOf[d.result.winner][kind] ?? 0 : 0));
    if (shells.length > 0) { allGuns += used; winGuns += won; }
    return { kind, used, won, dealt: sum((d) => shells.reduce((a, s) => a + (d.result.dealt[s] ?? 0), 0)) };
  });
  console.log('\nPart       battles it was in   damage   share of all   damage per battle   winners own it (1 = as much as any weapon)');
  for (const r of rows) {
    if (r.used === 0) continue;
    console.log(`  ${r.kind.padEnd(9)} ${String(r.used).padStart(10)} ${String(Math.round(r.dealt)).padStart(15)} ${pct(r.dealt, total).padStart(12)} ${(r.dealt / r.used).toFixed(0).padStart(16)} ${(r.won / r.used / (winGuns / allGuns)).toFixed(2).padStart(18)}`);
  }
  console.log(`  ramming ${pct(sum((d) => d.result.dealt.crash ?? 0), total)} of all damage`);
}

if (!isMainThread) {
  const game = await import(pathToFileURL(workerData.file).href);
  parentPort.on('message', (job) => {
    try { parentPort.postMessage({ job, result: job.fuzz ? game.fuzz(job) : game.play(job) }); }
    catch (e) { parentPort.postMessage({ job, error: String(e?.stack ?? e) }); }
  });
  parentPort.postMessage({ ready: true });
} else await main();
