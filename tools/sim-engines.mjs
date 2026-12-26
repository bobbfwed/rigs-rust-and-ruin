// Runs the two fixed battles of src/sim/scenarios.ts (one on the ground, one of rigs that fly, with fuel tanks that go up), two rounds of a live match between bots in two teams, and a planned
// battle with Cores steered by hand, in Node and in every browser found on this PC
// (headless), twice each, and compares the hashes. Every engine must compute the same battle.
// Usage: node tools/sim-engines.mjs
// The browsers get the bundled code from a tiny local server and report back to it; nothing leaves
// this computer. Only the browser processes this tool started are stopped again.
import { build } from 'esbuild';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = `
import { runBattle, runFlight } from './src/sim/scenarios';
import { createMatch, finishCombat, giveLive, hashState, startCombat, stepCombat } from './src/sim/index';
import { botPlan } from './src/bots/plan';
import { LiveBot } from './src/bots/live';
import { hashWorld } from './src/sim/physics';
import { layDown } from './src/sim/presets';
let righted = 0;
function rounds(live) {
  let s = createMatch({ map: live ? 'terraces' : 'shelf', seed: 77, seats: 4, teams: [0, 1, 0, 1], ...(live ? { live: true } : {}) });
  let out = '';
  for (let r = 0; r < 2 && !s.over; r++) {
    const c = startCombat(s, s.rigs.map((x) => (x.alive ? botPlan(s, x.seat, 'medium') : null)));
    const bots = live ? s.rigs.map((x) => new LiveBot(x.seat, 'hard')) : [];
    // Two of the Cores leave their rigs: one is steered to and fro, the other looks after itself.
    if (!live) { giveLive(c, { tick: 200, seat: 0, act: { t: 'eject', angle: 70 } }); for (let t = 230; t < 1100; t += 70) giveLive(c, { tick: t, seat: 0, act: t % 140 === 90 ? { t: 'jump', angle: 60, power: 90 } : { t: 'steer', x: t % 280 < 140 ? 80 : -100 } }); }
    while (!c.done) {
      if (!live && c.tick === 150) { const r1 = c.rigOf[1]; if (r1 >= 0) { for (let b = c.world.rigB0[r1] + 8; b < c.world.rigB0[r1] + 16; b++) c.world.bBroken[b] = 1; c.world.topoDirty = true; } }
      // One is knocked over: auto-upright stands it up again.
      if (c.tick === 300 && c.rigOf[2] >= 0 && !c.world.rigOut[c.rigOf[2]]) layDown(c.world, c.rigOf[2], 120);
      if (c.world.rigAuto[c.rigOf[2]] === 2) righted++;
      for (const b of bots) for (const act of b.think(c)) giveLive(c, { tick: c.tick, seat: b.seat, act });
      stepCombat(c);
    }
    out += hashWorld(c.world);
    s = finishCombat(c);
    out += hashState(s);
  }
  return out;
}
/** One short text for many hashes. */
const short = (t) => { let h = 7; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) >>> 0; return h.toString(16); };
export function twice() {
  const t0 = performance.now();
  const a = runBattle();
  const ms = performance.now() - t0;
  const b = runBattle();
  const more = short(rounds(true) + rounds(false));
  const f = runFlight(), g = runFlight();
  return { first: a.hash + f.hash + more, second: b.hash + g.hash + more, ticks: a.ticks, beams: a.beams, broken: a.broken, carves: a.carves, finite: a.finite && b.finite && f.finite && g.finite && righted > 60, msPerTick: ms / a.ticks };
}
`;
const BROWSERS = [
  { name: 'Edge', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', kind: 'chromium' },
  { name: 'Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', kind: 'chromium' },
  { name: 'Firefox', path: 'C:\\Program Files\\Mozilla Firefox\\firefox.exe', kind: 'firefox' },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'rrr-engines-'));
const results = [];
let failed = false;

try {
  await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'node.mjs'), logLevel: 'warning' });
  await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'rrrBattle', platform: 'browser', target: 'es2020', outfile: join(dir, 'browser.js'), logLevel: 'warning' });

  const node = (await import(pathToFileURL(join(dir, 'node.mjs')).href)).twice();
  results.push({ engine: `Node ${process.version} (V8 ${process.versions.v8})`, ...node });

  const script = readFileSync(join(dir, 'browser.js'), 'utf8');
  const page = `<!DOCTYPE html><meta charset="utf-8"><title>battle</title><body>running<script src="/battle.js"></script><script>
    try { var r = rrrBattle.twice(); r.agent = navigator.userAgent; fetch('/report', { method: 'POST', body: JSON.stringify(r) }).then(function () { document.body.textContent = 'done'; }); }
    catch (e) { fetch('/report', { method: 'POST', body: JSON.stringify({ error: String(e) }) }); }
  </script>`;
  let waiting = null;
  const server = createServer((req, res) => {
    if (req.url === '/battle.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(script); return; }
    if (req.url === '/report') {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => { res.writeHead(200); res.end('ok'); if (waiting) waiting(JSON.parse(body)); });
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;

  for (const browser of BROWSERS) {
    if (!existsSync(browser.path)) { console.log(`${browser.name}: not installed, skipped`); continue; }
    const profile = mkdtempSync(join(tmpdir(), 'rrr-profile-'));
    const args = browser.kind === 'firefox'
      ? ['-headless', '-no-remote', '-wait-for-browser', '-profile', profile, url]
      : ['--headless=new', '--disable-gpu', '--no-first-run', '--mute-audio', `--user-data-dir=${profile}`, url];
    const child = spawn(browser.path, args, { stdio: 'ignore' });
    const report = await Promise.race([new Promise((r) => { waiting = r; }), sleep(120000).then(() => ({ error: 'no answer within two minutes' }))]);
    waiting = null;
    // Stop exactly the browser this tool started (and its helpers), by its process id.
    await new Promise((r) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => r()));
    await sleep(800);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a file; harmless */ }
    if (report.error) { console.log(`${browser.name}: FAILED (${report.error})`); failed = true; continue; }
    const version = /(Firefox|Edg|Chrome)\/[\d.]+/.exec(report.agent.replace(/Chrome\/[\d.]+ (?=.*Edg)/, ''));
    results.push({ engine: `${browser.name} (${version ? version[0] : 'unknown version'})`, ...report });
  }
  server.close();
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
}

const want = results[0].first;
for (const r of results) {
  const ok = r.first === want && r.second === want && r.finite;
  if (!ok) failed = true;
  console.log(`${ok ? 'SAME ' : 'DIFFERENT'}  ${r.first}  ${r.second}  ${r.msPerTick.toFixed(2)} ms/tick  ${r.engine}`);
}
console.log(`${results[0].ticks} ticks, ${results[0].beams} beams, ${results[0].broken} snapped, ${results[0].carves} holes.`);
console.log(failed ? 'NOT all engines agree.' : `All ${results.length} engines computed the same battle, twice each.`);
process.exit(failed ? 1 : 0);
