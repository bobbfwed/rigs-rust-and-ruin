// Plays many bot matches, on several processor cores at once, and prints what matters for the balance.
// Usage: node tools/match.mjs [matches=200] [--seats=2,4,8] [--maps=terraces,shelf,quarry,longgorge,yard,hollow]
//        [--where] (how long each start lasts, and the places where the ruin and falls end rigs; live: also those where bots are held fast or wait)
//        [--live] [--teams] (seats take turns: 0 1 0 1 ...; --teams=3 gives team 0 three seats)
//        [--gravity=normal|low|heavy|fickle|fading] [--payout=0.5|1|1.5|2|3] (the settings of the lobby)
//        [--level=medium|easy|hard|mix, or one per seat: easy,medium,medium] [--duel=hard,medium] [--seed=1] [--jobs=N] [--fuzz=N]
// --duel=a,b lets two levels play each other, every match also with the seats swapped.
// --old=folder lets half of the seats play with the bots of other sources (the folder that holds their src), to see whether new ones are better.
// Matches are spread evenly over the maps and the numbers of players, and the same seed gives the same
// matches. --fuzz=N instead plays N short matches with random legal and illegal plans and checks every
// state (tests do the same with fewer).
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// What runs in the workers, bundled from the sources.
const entry = `
import { PARTS, SHELLS, applyBuild, createMatch, finishCombat, mapById, startCombat, stepCombat, rigWorth, partIndex, whereabouts } from './src/sim/index';
import { EV, EV_STRIDE, grounded, rigTilt } from './src/sim/physics';
import { seesNow } from './src/sim/index';
import { giveLive } from './src/sim/index';
import { LiveBot } from './src/bots/live';
import { botPlan, characterOf } from './src/bots/plan';
import { isFlier } from './src/bots/drawings';
import { fuzzMatch } from './src/sim/fuzz';

// Whether the place where a rig was seen lies within the sight of the viewer at the end of the battle.
const seen = (c, v, k) => { const j = c.world.rigCore[c.rigOf[v]]; const dx = c.world.jx[j] - k.x, dy = c.world.jy[j] - k.y; return dx * dx + dy * dy < c.range[v] * c.range[v]; };
const LEVELS = ['easy', 'medium', 'hard'];
export const fuzz = (job) => fuzzMatch(job.seed, job.map, job.seats, job.rounds);

export const bots = { botPlan, LiveBot };
// others: bots of other sources, for the seats in job.old.
export function play(job, others) {
  const of = (seat) => (others && job.old && job.old[seat] ? others : bots);
  const t0 = performance.now();
  const teams = job.teams ? Array.from({ length: job.seats }, (_, i) => (job.teams > 0 ? (i < job.teams ? 0 : 1) : i % 2)) : undefined;
  let s = createMatch({ map: job.map, seed: job.seed, seats: job.seats, ...(teams ? { teams } : {}), ...(job.live ? { live: true } : {}), gravity: job.gravity, payout: job.payout });
  const byX = s.rigs.map((r) => r.seat).sort((a, b) => s.rigs[a].x - s.rigs[b].x);
  const levels = s.rigs.map((r) => job.level === 'mix' ? LEVELS[(r.seat + job.seed) % 3] : job.levels ? job.levels[r.seat % job.levels.length] : job.level);
  const out = { rounds: 0, outs: [], winner: -1, winnerStart: -1, winnerLevel: '', dealt: {}, guns: {}, gunsOf: s.rigs.map(() => ({})), beams: [], worth: [], credits: [], idle: 0, plans: 0, noShot: 0, mute: 0, chances: 0, saw: s.rigs.map(() => 0), knows: [], income: [], lost: [], characters: s.rigs.map((r) => (isFlier(s, r.seat) ? 'flier' : characterOf(job.seed, r.seat))), botWorst: 0, ticks: 0, botMs: 0, stepMs: 0, met: 0, hurt: 0, crates: 0, mateHits: 0, foeHits: 0, matePoints: 0, foePoints: 0, thinkMs: 0, thinkWorst: 0, acts: 0, loose: 0, west: '', hands: { n: 0, drives: 0, held: 0, lies: 0, waits: 0, battles: 0, mute: 0, way: 0 }, heldAt: {}, waitsAt: {} };
  while (!s.over) {
    const b0 = performance.now();
    const plans = s.rigs.map((r) => { if (!r.alive) return null; const t = performance.now(); const p = of(r.seat).botPlan(s, r.seat, levels[r.seat]); out.botWorst = Math.max(out.botWorst, performance.now() - t); return p; });
    out.botMs += performance.now() - b0;
    const c0 = performance.now();
    const c = startCombat(s, plans);
    let worth = 0, n = 0;
    const beams = [];
    c.rigs.forEach((rig, seat) => {
      if (!rig) return;
      n++;
      out.plans++;
      if (plans[seat].build.length === 0 && plans[seat].orders.length === 0) out.idle++;
      const shoots = plans[seat].orders.some((o) => o.t === 'fire');
      if (!shoots) out.noShot++;
      // Somebody seen, or seen in the last battle, within the reach of a cannon (it shoots 980 high at most, straight up).
      if (rig.parts.some((p) => PARTS[partIndex(p.kind)].shell) && whereabouts(s, seat).some((k) => (k.now || s.round - k.round <= 1) && Math.abs(k.x - rig.x) < 1400 && Math.abs(k.y - rig.y) < 500)) { out.chances++; if (!shoots) out.mute++; }
      beams.push(rig.beams.length);
      worth += rigWorth(rig);
      for (const p of rig.parts) {
        out.guns[p.kind] = (out.guns[p.kind] ?? 0) + 1;
        out.gunsOf[seat][p.kind] = (out.gunsOf[seat][p.kind] ?? 0) + 1;
      }
    });
    out.beams.push(beams);
    out.worth.push(worth / n);
    const bots = job.live ? s.rigs.map((r) => (r.alive ? new (of(r.seat).LiveBot)(r.seat, levels[r.seat]) : null)) : [];
    const wasOut = s.rigs.map(() => false);
    const shotBy = s.rigs.map(() => false);
    const cameFrom = s.rigs.map((_, i) => (c.rigs[i] ? c.world.jx[c.world.rigCore[c.rigOf[i]]] : 0));
    while (!c.done) {
      for (const b of bots) {
        if (!b) continue;
        const t = performance.now();
        for (const act of b.think(c)) { giveLive(c, { tick: c.tick, seat: b.seat, act }); out.acts++; }
        const took = performance.now() - t;
        out.thinkMs += took;
        if (took > out.thinkWorst) out.thinkWorst = took;
      }
      if (job.live && c.tick % 12 === 0) for (const run of c.runs) {
        const r = c.rigOf[run.seat], w = c.world;
        if (!w.rigAlive[r] || w.rigOut[r]) continue;
        const h = out.hands, j = w.rigCore[r];
        h.n++;
        const tilt = Math.abs(rigTilt(w, r)), slow = Math.abs(w.jvx[j]) < 12 && grounded(w, r);
        const spot = Math.round(w.jx[j] / 200) * 200 + ',' + Math.round(w.jy[j] / 200) * 200;
        if (tilt > 50 && grounded(w, r)) h.lies++;
        else if (run.dir !== 0) { h.drives++; if (slow) { h.held++; out.heldAt[spot] = (out.heldAt[spot] ?? 0) + 1; } }
        else if (slow && !s.rigs.some((o) => c.rigOf[o.seat] >= 0 && o.seat !== run.seat && w.rigAlive[c.rigOf[o.seat]] && !(teams && teams[o.seat] === teams[run.seat]) && seesNow(c, run.seat, o.seat))) { h.waits++; out.waitsAt[spot] = (out.waitsAt[spot] ?? 0) + 1; }
      }
      for (const run of c.runs) if (run.readyAt.size > 0) shotBy[run.seat] = true;
      stepCombat(c);
      const w = c.world;
      for (let r = 0; r < w.nr; r++) if (w.rigOut[r] && w.rigAlive[r] && !wasOut[w.rigSeat[r]]) { wasOut[w.rigSeat[r]] = true; out.loose++; }
      if (teams) for (let e = 0; e < w.nev; e++) {
        const o = e * EV_STRIDE;
        if (w.events[o] !== EV.CORE_HIT || w.events[o + 6] < 0 || w.events[o + 6] === w.events[o + 3]) continue;
        const mate = teams[w.rigSeat[w.events[o + 3]]] === teams[w.rigSeat[w.events[o + 6]]];
        out[mate ? 'mateHits' : 'foeHits']++;
        out[mate ? 'matePoints' : 'foePoints'] += w.events[o + 4];
      }
    }
    out.ticks += c.tick;
    if (job.live) for (const run of c.runs) { const j = c.world.rigCore[c.rigOf[run.seat]]; out.hands.battles++; if (!shotBy[run.seat]) out.hands.mute++; out.hands.way += Math.abs(c.world.jx[j] - cameFrom[run.seat]); }
    SHELLS.forEach((row, i) => { if (c.world.dealtBy[i] > 0) out.dealt[row.id] = (out.dealt[row.id] ?? 0) + c.world.dealtBy[i]; });
    out.dealt.crash = (out.dealt.crash ?? 0) + c.world.dealtBy[SHELLS.length];
    if (c.world.dealtBy[SHELLS.length + 1] > 0) out.dealt.tank = (out.dealt.tank ?? 0) + c.world.dealtBy[SHELLS.length + 1];
    const next = finishCombat(c);
    out.stepMs += performance.now() - c0;
    next.rigs.forEach((r, i) => { if (s.rigs[i].alive && !r.alive) out.outs.push({ round: s.round, start: byX.indexOf(i), how: r.out.how, self: r.out.by === i, x: c.world.jx[c.world.rigCore[c.rigOf[i]]], y: c.world.jy[c.world.rigCore[c.rigOf[i]]], core: s.rigs[i].core, level: levels[i] }); });
    const paid = next.rigs.filter((r) => r.alive && r.earned).map((r) => r.earned);
    out.income.push({ n: paid.length, base: 0, balance: 0, damage: 0, scrap: 0, crates: 0 });
    for (const e of paid) for (const k of ['base', 'balance', 'damage', 'scrap', 'crates']) out.income.at(-1)[k] += e[k];
    c.known.forEach((row, v) => { if (c.rigs[v] && !out.saw[v] && row.some((k, o) => o !== v && k && k.round === s.round)) out.saw[v] = s.round; });
    // How many of the others each player knows a place of, and how many there are.
    out.knows.push(next.rigs.flatMap((r) => (r.alive ? [[next.known[r.seat].filter((k) => k).length, next.rigs.filter((o) => o.alive).length - 1]] : [])));
    // How much of a Core goes in one battle, for those who lose any.
    next.rigs.forEach((r, i) => { const d = s.rigs[i].core - r.core; if (s.rigs[i].alive && d > 0.02) out.lost.push(d); });
    out.rounds++;
    if (!out.met && c.known.some((row, v) => c.rigs[v] && row.some((k, o) => c.rigs[o] && k && k.round === s.round && seen(c, v, k)))) out.met = out.rounds;
    if (!out.hurt && next.rigs.some((r) => r.damageDealt > 0)) out.hurt = out.rounds;
    out.crates += next.rigs.reduce((a, r) => a + (r.earned?.crates > 0 ? 1 : 0), 0);
    s = next;
  }
  out.winner = s.winner;
  if (teams) out.west = s.winnerTeam < 0 ? 'draw' : s.winnerTeam === teams[byX[0]] ? 'west' : 'east';
  out.winnerStart = s.winner < 0 ? -1 : byX.indexOf(s.winner);
  out.winnerLevel = s.winner < 0 ? '' : levels[s.winner];
  out.stood = s.rigs.map((r, i) => ({ level: levels[i], rounds: r.alive ? out.rounds : r.outRound }));
  out.lasted = byX.map((i) => (s.rigs[i].alive ? out.rounds + 1 : s.rigs[i].outRound));
  out.holes = s.carves.length;
  out.ms = performance.now() - t0;
  return out;
}
`;

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, otherwise) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? otherwise;
  const matches = Number(args.find((a) => /^\d+$/.test(a))) || 200;
  const maps = opt('maps', 'terraces,shelf,quarry,longgorge,yard,hollow').split(',');
  const seats = opt('seats', '2,4,8').split(',').map(Number);
  const seed = Number(opt('seed', '1'));
  const level = opt('level', 'medium');
  const duel = opt('duel', '');
  const live = args.includes('--live');
  const teams = args.includes('--teams') ? -1 : Number(opt('teams', '0'));
  const rules = { gravity: opt('gravity', 'normal'), payout: Number(opt('payout', '1')) };
  const fuzz = Number(opt('fuzz', '0'));
  const cores = Number(opt('jobs', String(Math.max(1, cpus().length - 1))));
  const jobs = [];
  for (let i = 0; i < (fuzz || matches); i++) {
    if (duel) {
      const two = duel.split(',');
      jobs.push({ map: maps[(i >> 1) % maps.length], seats: 2, seed: seed * 100003 + (i >> 1), live, teams, ...rules, levels: i % 2 ? [two[1], two[0]] : two });
      continue;
    }
    const n = seats[i % seats.length];
    const map = maps[Math.floor(i / seats.length) % maps.length];
    jobs.push(fuzz ? { fuzz: true, map, seats: n, seed: seed * 100003 + i, rounds: 4 } : { map, seats: n, seed: seed * 100003 + i, live, teams, ...rules, ...(level.includes(',') ? { levels: level.split(',') } : { level }) });
  }
  // Half of the seats play the bots of the other sources, and in the next match the other half.
  if (opt('old', '')) jobs.forEach((j, i) => { j.old = Array.from({ length: j.seats }, (_, k) => (j.teams ? (k % 2) : ((k >> 1) + k) % 2) === (i >> 1) % 2); });
  // The long ones first, so that no core is left with one at the end.
  jobs.sort((a, b) => b.seats - a.seats);

  const dir = mkdtempSync(join(tmpdir(), 'rrr-match-'));
  const started = performance.now();
  const done = [];
  const failed = [];
  try {
    const file = join(dir, 'match.mjs');
    await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'warning' });
    const old = opt('old', '');
    const oldFile = old ? join(dir, 'old.mjs') : '';
    if (old) await build({ stdin: { contents: "export { botPlan } from './src/bots/plan'; export { LiveBot } from './src/bots/live';", resolveDir: resolve(old), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: oldFile, logLevel: 'warning' });
    await new Promise((resolve, reject) => {
      let open = 0;
      const total = jobs.length;
      for (let k = 0; k < Math.min(cores, total); k++) {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { file, oldFile } });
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
  for (const f of failed.slice(0, 2)) console.log(`FAILED ${JSON.stringify(f.job)}\n${f.error}`);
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
  const args = process.argv.slice(2);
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
  const whole = outs.filter((o) => o.how !== 'fall');
  const sudden = (l) => pct(l.filter((o) => o.core > 0.8).length, l.length);
  const lost = done.flatMap((d) => d.result.lost).sort((a, b) => a - b);
  console.log(`  Core above 80% when the battle began: ${sudden(whole)} (without falls), by a shot ${sudden(outs.filter((o) => o.how === 'shot'))}; a battle that hurts a Core takes ${pct(median(lost), 1)} of it (one in ten ${pct(lost[Math.floor(lost.length * 0.9)] ?? 0, 1)})`);
  if (args.includes('--where')) for (const m of [...new Set(done.map((d) => d.job.map))].sort()) for (const how of ['ruin', 'fall']) { const at = {}; for (const o of done.filter((d) => d.job.map === m).flatMap((d) => d.result.outs)) if (o.how === how) { const k = `${Math.round(o.x / 300) * 300},${Math.round(o.y / 300) * 300}`; at[k] = (at[k] ?? 0) + 1; } console.log(`  ${how} on ${m}: ${Object.entries(at).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([p, n]) => `${p}: ${n}`).join('  ')}`); }
  const early = outs.filter((o) => o.round <= 2);
  if (early.length > 0) console.log(`  in rounds 1 and 2: ${['shot', 'crash', 'ruin', 'fall'].map((h) => `${h} ${early.filter((o) => o.how === h).length}`).join(', ')}`);
  const perRound = [];
  for (let r = 0; r < 15; r++) {
    const l = done.filter((d) => d.result.beams.length > r);
    if (l.length === 0) break;
    perRound.push(`${r + 1}: ${median(l.flatMap((d) => d.result.beams[r]))} / ${mean(l.map((d) => d.result.worth[r])).toFixed(0)} / ${outs.filter((o) => o.round === r + 1).length}`);
  }
  console.log(`\nPer round: median beams per living rig / worth / knock-outs\n  ${perRound.join('   ')}`);
  const total2 = (k) => done.reduce((a, d) => a + d.result[k], 0);
  if (done.some((d) => d.job.teams)) console.log(`Teams: won by the west ${done.filter((d) => d.result.west === 'west').length}, the east ${done.filter((d) => d.result.west === 'east').length}, nobody ${done.filter((d) => d.result.west === 'draw').length}; hits on Cores of the own team ${pct(total2('mateHits'), total2('mateHits') + total2('foeHits'))}, of all damage to Cores ${pct(total2('matePoints'), total2('matePoints') + total2('foePoints'))}`);
  if (done.some((d) => d.job.teams)) for (const n of [...new Set(done.map((d) => d.job.seats))].sort((a, b) => a - b)) console.log(`  ${n} players, west to east: ${[...new Set(done.map((d) => d.job.map))].sort().map((m) => { const l = done.filter((d) => d.job.map === m && d.job.seats === n); return `${m} ${l.filter((d) => d.result.west === 'west').length}:${l.filter((d) => d.result.west === 'east').length}`; }).join(', ')}`);
  if (done.some((d) => d.job.live)) console.log(`Live: ${(total2('thinkMs') / total2('ticks')).toFixed(3)} ms of thinking per tick for all bots together, the longest ${Math.max(...done.map((d) => d.result.thinkWorst)).toFixed(1)} ms; ${(total2('acts') / total2('ticks') * 60).toFixed(1)} acts per second`);
  if (done.some((d) => d.job.live)) {
    const h = (l, k) => l.reduce((a, d) => a + d.result.hands[k], 0);
    for (const [name, l] of [['all', done], ...[...new Set(done.map((d) => d.job.map))].sort().map((m) => [m, done.filter((d) => d.job.map === m)])]) {
      console.log(`  hands ${name.padEnd(10)} drives ${pct(h(l, 'drives'), h(l, 'n'))} of the time, held fast for ${pct(h(l, 'held'), h(l, 'drives'))} of that; lies ${pct(h(l, 'lies'), h(l, 'n'))}; waits with nobody in sight ${pct(h(l, 'waits'), h(l, 'n'))}; battles without a shot ${pct(h(l, 'mute'), h(l, 'battles'))}; ends ${(h(l, 'way') / h(l, 'battles')).toFixed(0)} from where it began`);
      if (args.includes('--where') && name !== 'all') for (const k of ['heldAt', 'waitsAt']) { const at = {}; for (const d of l) for (const [p, n] of Object.entries(d.result[k])) at[p] = (at[p] ?? 0) + n; console.log(`    ${k} ${Object.entries(at).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([p, n]) => `${p}: ${n}`).join('  ')}`); }
    }
  }
  console.log(`Cores out of their cradle but alive: ${(total2('loose') / total2('rounds')).toFixed(2)} per battle`);
  const pay = [];
  for (let r = 0; r < 10; r++) {
    const l = done.map((d) => d.result.income[r]).filter((x) => x && x.n > 0);
    const all = l.reduce((a, x) => a + x.n, 0);
    if (all > 0) pay.push(`${r + 1}: ${['base', 'balance', 'damage', 'scrap', 'crates'].map((k) => (l.reduce((a, x) => a + x[k], 0) / all).toFixed(0)).join(' ')}`);
  }
  console.log(`Income after round: base, balance, damage, scrap, crates\n  ${pay.join('   ')}`);
  const plans = done.reduce((a, d) => a + d.result.plans, 0);
  console.log(`A foe known and near, but no shot planned: ${pct(done.reduce((a, d) => a + d.result.mute, 0), done.reduce((a, d) => a + d.result.chances, 0))}; a plan takes ${(done.reduce((a, d) => a + d.result.botMs, 0) / plans).toFixed(0)} ms, the longest ${Math.max(...done.map((d) => d.result.botWorst)).toFixed(0)} ms`);
  console.log(`Plans: ${plans}, empty ${done.reduce((a, d) => a + d.result.idle, 0)}, without a shot ${pct(done.reduce((a, d) => a + d.result.noShot, 0), plans)}; holes per match ${mean(done.map((d) => d.result.holes)).toFixed(0)}; seconds per battle ${(done.reduce((a, d) => a + d.result.ticks, 0) / done.reduce((a, d) => a + d.result.rounds, 0) / 60).toFixed(1)}`);

  for (const n of [...new Set(done.map((d) => d.job.seats))].sort((a, b) => a - b)) {
    const l = done.filter((d) => d.job.seats === n && d.result.winner >= 0);
    const count = (f) => Array.from({ length: n }, (_, i) => l.filter((d) => f(d) === i).length).join(' ');
    const perMap = [...new Set(l.map((d) => d.job.map))].sort().map((m) => `${m} ${Array.from({ length: n }, (_, i) => l.filter((d) => d.job.map === m && d.result.winnerStart === i).length).join(' ')}`);
    if (args.includes('--where')) for (const m of [...new Set(done.map((d) => d.job.map))].sort()) { const k = done.filter((d) => d.job.map === m && d.job.seats === n); console.log(`  by start on ${m}, rounds lasted (out by shot/ruin/fall): ${Array.from({ length: n }, (_, i) => `${mean(k.map((d) => d.result.lasted[i])).toFixed(1)} (${['shot', 'ruin', 'fall'].map((w) => k.flatMap((d) => d.result.outs).filter((o) => o.start === i && o.how === w).length).join('/')})`).join('  ')}`); }
    console.log(`Wins with ${n} players: by seat ${count((d) => d.result.winner)};  by start from left to right ${count((d) => d.result.winnerStart)} (${perMap.join(', ')})`);
  }
  for (const n of [...new Set(done.map((d) => d.job.seats))].sort((a, b) => a - b)) {
    const l = done.filter((d) => d.job.seats === n);
    const by = (f, k) => pct(l.filter((d) => d.result[f] > 0 && d.result[f] <= k).length, l.length);
    const saw = (k) => pct(l.reduce((a, d) => a + d.result.saw.filter((v) => v > 0 && v <= k).length, 0), l.length * n);
    console.log(`First sight with ${n} players: a player has seen somebody by round 1 ${saw(1)}, 2 ${saw(2)}, 3 ${saw(3)} (by 3 on ${[...new Set(l.map((d) => d.job.map))].sort().map((m) => { const k = l.filter((d) => d.job.map === m); return `${m} ${pct(k.reduce((a, d) => a + d.result.saw.filter((v) => v > 0 && v <= 3).length, 0), k.length * n)}`; }).join(', ')})`);
    const knows = (r) => l.flatMap((d) => d.result.knows[r - 1] ?? []);
    const told = [1, 2, 3, 4].map((r) => { const k = knows(r).map((x) => x[0]).sort((a, b) => a - b); return `${r}: ${median(k)} (${k[Math.floor(k.length * 0.1)]} to ${k[Math.floor(k.length * 0.9)]}) of ${mean(knows(r).map((x) => x[1])).toFixed(1)}`; });
    console.log(`  others known after round ${told.join(', ')}; never saw anybody by round 3: ${pct(l.reduce((a, d) => a + d.result.saw.filter((v, i) => (v === 0 || v > 3) && d.result.stood[i].rounds > 3).length, 0), l.length * n)}`);
    console.log(`  first saw somebody in round 1 / 2 / 3 / later: ${[...new Set(l.map((d) => d.job.map))].sort().map((m) => { const v = l.filter((d) => d.job.map === m).flatMap((d) => d.result.saw); const at = (f) => pct(v.filter(f).length, v.length); return `${m} ${at((x) => x === 1)} ${at((x) => x === 2)} ${at((x) => x === 3)} ${at((x) => x === 0 || x > 3)}`; }).join(', ')}`);
    console.log(`  first meeting: somebody in sight by round 1 ${by("met", 1)}, 2 ${by("met", 2)}, 3 ${by("met", 3)}; first damage by round 2 ${by("hurt", 2)}, 3 ${by("hurt", 3)}, 4 ${by("hurt", 4)}; crates taken per match ${mean(l.map((d) => d.result.crates)).toFixed(1)}`);
  }
  if (done.some((d) => d.job.old)) {
    const won = (o) => done.filter((d) => d.result.winner >= 0 && d.job.old[d.result.winner] === o).length;
    const l = done.flatMap((d) => d.result.stood.map((x, i) => ({ old: d.job.old[i], rounds: x.rounds })));
    console.log(`New bots against old ones: ${won(false)} to ${won(true)}; lasted ${mean(l.filter((x) => !x.old).map((x) => x.rounds)).toFixed(2)} rounds against ${mean(l.filter((x) => x.old).map((x) => x.rounds)).toFixed(2)}`);
  }
  const levels = [...new Set(done.map((d) => d.result.winnerLevel).filter(Boolean))];
  const stood = done.flatMap((d) => d.result.stood);
  if (new Set(stood.map((x) => x.level)).size > 1) console.log(`Lasted by level: ${[...new Set(stood.map((x) => x.level))].sort().map((v) => { const l = stood.filter((x) => x.level === v).map((x) => x.rounds).sort((a, b) => a - b); return `${v} median ${median(l)} (10% to 90%: ${l[Math.floor(l.length * 0.1)]} to ${l[Math.floor(l.length * 0.9)]}), out by round 3 ${pct(l.filter((x) => x <= 3).length, l.length)}`; }).join(';  ')}`);
  if (levels.length > 1) console.log(`Wins by level: ${levels.sort().map((v) => `${v} ${done.filter((d) => d.result.winnerLevel === v).length}`).join(', ')}`);

  const kinds = [...new Set(done.flatMap((d) => d.result.characters))].sort();
  console.log(`Characters, wins per match (1 = its share): ${kinds.map((k) => `${k} ${(done.filter((d) => d.result.winner >= 0 && d.result.characters[d.result.winner] === k).length / Math.max(0.01, done.reduce((a, d) => a + d.result.characters.filter((c) => c === k).length / d.job.seats, 0))).toFixed(2)}`).join(', ')}`);

  // Weapons: what they do, and whether those who win have more of them than their share.
  const family = { cannon: ['cannon'], scatter: ['pellet'], mortar: ['mortar'], drill: ['drill'], cluster: ['cluster', 'bomblet'], railgun: ['rail'], howitzer: ['howitzer'], emp: ['emp'], flak: [], dome: [], repair: [], thruster: [], tank: ['tank'], wheel: [], bigwheel: [], giantwheel: [], track: [] };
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
  const others = workerData.oldFile ? (await import(pathToFileURL(workerData.oldFile).href)) : null;
  parentPort.on('message', (job) => {
    try { parentPort.postMessage({ job, result: job.fuzz ? game.fuzz(job) : game.play(job, others) }); }
    catch (e) { parentPort.postMessage({ job, error: String(e?.stack ?? e) }); }
  });
  parentPort.postMessage({ ready: true });
} else await main();
