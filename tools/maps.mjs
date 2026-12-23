// Draws the maps of the game to pictures and measures how long their ground takes to build.
// Usage: node tools/maps.mjs [map id ...] [--seed=N] [--all] [--routes[=holes]] [--no-pictures]
//   --all      the test maps too
//   --routes   also finds, with a real starter rig that drives and hops in the real physics, the way from
//              every start to the middle, and lists places it can get into but not out of again;
//              --routes=60 does it on ground with 60 random holes. A second check asks whether a grown rig,
//              200 wide and 220 high, gets to the middle too, and how high a rig may be at most from each start
// For each map, in explore/maps/:
//   <id>.png          the ground as built: starts with a settled starter rig and the room of 300 x 300 it
//                     may grow into, which starts 2, 4 and 8 players use, the safe area of every round
//   <id>-holes.png    the same ground after 60 random holes of mixed weapons
//   <id>-plain.png    only the ground against the sky, small, to judge the outline
// The pictures are made by a small page served from this computer and photographed by realshot.mjs.
import { build } from 'esbuild';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const seed = Number(args.find((a) => a.startsWith('--seed='))?.slice(7)) || 7;
const wanted = args.filter((a) => !a.startsWith('--'));

const entry = `
import { AIR, ANCHOR, DIRT, GIRDER, SHELLS } from './src/sim/constants';
import { makeRng, rngFloat, rngRange } from './src/sim/fixed';
import { GAME_MAPS, MAPS, mapById, startsFor } from './src/sim/maps';
import { findPlace, shapeOf } from './src/sim/place';
import { addRig, createWorld, hop, setControls, step } from './src/sim/physics';
import { RigDraft, starterRig } from './src/sim/presets';
import { RUN_UP, hopTo } from './src/bots/pilot';
import { PUSH, reachFrom } from './src/bots/ways';
import { buildTerrain, rayGround, solidAt, surfaceBelow } from './src/sim/terrain';

export const ids = (all) => (all ? MAPS : GAME_MAPS).map((m) => ({ id: m.id, w: m.w, h: m.h }));

// Holes the way a match makes them: a weapon at random, where a shell from above or from the side lands.
export function holes(map, seed, n) {
  const t = buildTerrain(map, seed, []);
  const rng = makeRng(seed * 31 + 5);
  const kinds = ['cannon', 'cannon', 'cannon', 'mortar', 'mortar', 'drill', 'rail', 'bomblet', 'howitzer'];
  const out = [];
  for (let i = 0; out.length < n && i < n * 60; i++) {
    const x = rngRange(rng, 40, map.w - 40);
    // From a point in the open, straight down.
    const from = rngRange(rng, 0, map.h - 200);
    if (solidAt(t, x, from)) continue;
    const y = surfaceBelow(t, x, from);
    if (y < 0) continue;
    const kind = kinds[rngRange(rng, 0, kinds.length - 1)];
    const row = SHELLS.find((s) => s.id === kind);
    const long = row.carve === 'bore' || row.carve === 'slot';
    const ux = row.carve === 'slot' ? (rngFloat(rng) < 0.5 ? -1 : 1) * 0.97 : (rngFloat(rng) - 0.5) * 1.4;
    const uy = Math.sqrt(1 - ux * ux);
    const x2 = long ? Math.round(x + ux * row.carveLen) : x;
    const y2 = Math.round(long ? y + uy * row.carveLen : y);
    out.push({ shape: row.carve, x, y: Math.round(y), r: row.carveR, x2, y2, n: rngRange(rng, 0, 65535) });
    if (row.chamberR > 0) out.push({ shape: 'blast', x: x2, y: y2, r: row.chamberR, x2, y2, n: rngRange(rng, 0, 65535) });
  }
  return out;
}

// The part of the map where the last rounds are fought.
export function middle(map) {
  const last = map.ruinPlan[map.ruinPlan.length - 1];
  if (map.ruin === 'none') return { x0: map.w / 2 - 550, x1: map.w / 2 + 550, floor: map.h };
  return { x0: last.left, x1: last.right, floor: last.floor };
}

// A rig as they are from round 4 on: 200 wide, 220 high, on four wheels.
export function grownRig(x, y) {
  const d = new RigDraft(0, x, y);
  for (const s of [1, -1]) {
    for (const [ax, ay, bx, by] of [[2, 2, 5, 3], [2, 0, 5, 3], [2, 0, 5, -1], [2, -2, 5, -1], [5, -1, 5, 3], [5, 3, 9, 3], [5, -1, 9, 3], [5, -1, 6, -7], [2, -2, 6, -7], [2, -2, 2, -7], [2, -7, 6, -7], [6, -7, 6, -13], [2, -7, 6, -13], [2, -7, 2, -13], [2, -13, 6, -13], [2, -13, 3, -17], [6, -13, 3, -17]]) d.beam(ax * s, ay, bx * s, by, 'timber');
    d.part(5 * s, 3, 'wheel');
    d.part(9 * s, 3, 'wheel');
  }
  d.beam(-2, -7, 2, -7, 'timber');
  d.beam(-2, -13, 2, -13, 'timber');
  d.beam(-3, -17, 3, -17, 'timber');
  return d.rig;
}

// The highest rig that gets from each start to the middle without help from the winch, by the bots' way-finding.
export function headroom(id, seed) {
  const map = mapById(id);
  const t = buildTerrain(map, seed, []);
  const goal = middle(map);
  const out = [];
  for (let i = 0; i < map.starts.length; i += 2) {
    const y = surfaceBelow(t, map.starts[i], map.starts[i + 1]) - 20;
    let best = 0;
    for (let high = 100; high <= 400; high += 20) {
      // (The way-finding adds a tenth for slopes; here the free height itself is asked for.)
      const r = reachFrom(t, map.starts[i], y, { tall: high / 1.1, half: 100, drop: 260, hop: (dx, up) => hopTo(dx, -(Math.floor(up / 8) + 1) * 8, 1, RUN_UP, { mass: 600, facing: [] }, 100) !== null });
      const f = r.floors;
      let at = -1;
      for (let n = 0; n < f.x.length; n++) if (f.x[n] > goal.x0 && f.x[n] < goal.x1 && f.y[n] < goal.floor && r.cost[n] < Infinity && (at < 0 || r.cost[n] < r.cost[at])) at = n;
      for (let n = at; n >= 0; n = r.prev[n]) if (r.how[n] === PUSH) at = -1;
      if (at < 0) break;
      best = high;
    }
    out.push(best);
  }
  return out;
}

// Every place a starter rig can get to from the starts, by trying out moves from each place it reached:
// a short drive to both sides and, where the way is blocked or broken off, hops with a run-up. After each
// move it is stood upright, as after a round. Times are in ticks, 1200 to a round.
export function routes(id, seed, holeCount, grown) {
  const make = grown ? (seat, x, y) => grownRig(x, y) : starterRig;
  const map = mapById(id);
  const t = buildTerrain(map, seed, holeCount ? holes(map, seed, holeCount) : []);
  const goal = middle(map);
  const size = shapeOf(make(0, 0, 0));
  const place = (x, y) => findPlace(t, size, x, y, []);
  const nodes = new Map();
  const list = [];
  const node = (at) => {
    const key = Math.round(at.x / 80) + ',' + Math.round(at.y / 60);
    let n = nodes.get(key);
    if (!n) {
      n = { x: at.x, y: at.y, out: [], goal: at.x > goal.x0 && at.x < goal.x1 && at.y < goal.floor, cost: Infinity };
      nodes.set(key, n);
      list.push(n);
    }
    return n;
  };
  const broken = (x, y, dir) => {
    let was = y + 40;
    for (let k = 20; k <= 300; k += 20) {
      const at = surfaceBelow(t, x + dir * k, was - 45);
      if (at < 0 || at > was + 60 || at < was - 40) return true;
      was = at;
    }
    return false;
  };
  const move = (from, dir, run, angle, power) => {
    const w = createWorld({ terrain: t });
    const r = addRig(w, make(0, from.x, from.y));
    const c = w.rigCore[r];
    let ticks = 0;
    let since = 0;
    let last = w.jx[c];
    let hopped = -1;
    setControls(w, r, dir, false);
    for (; ticks < 420; ticks++) {
      step(w);
      if (w.rigAlive[r] === 0) return null;
      const gone = (w.jx[c] - from.x) * dir;
      if (hopped < 0 && angle > 0 && (gone >= run || ticks === 100)) { hop(w, r, dir > 0 ? angle : 180 - angle, power); hopped = ticks; }
      if (angle > 0 ? hopped >= 0 && ticks > hopped + 130 : gone >= 110) break;
      if (++since === 50) { if (angle === 0 && Math.abs(w.jx[c] - last) < 6) break; last = w.jx[c]; since = 0; }
    }
    setControls(w, r, 0, false);
    // Until it has come to rest (or fallen all the way).
    for (let still = 0; still < 20 && ticks < 900; ticks++) { step(w); still = Math.abs(w.jvy ? w.jvy[c] : 0) < 6 ? still + 1 : 0; }
    if (w.rigAlive[r] === 0) return null;
    const at = place(w.jx[c], w.jy[c]);
    // A battle's jump fuel is 100, so a hop costs that share of a round, less what the rig drives meanwhile.
    return at ? { to: node(at), ticks: ticks + (angle > 0 ? power * 8 : 0) } : null;
  };
  const starts = [];
  for (let i = 0; i < map.starts.length; i += 2) starts.push(node(place(map.starts[i], map.starts[i + 1] + 40)));
  for (let i = 0; i < list.length && i < 4000; i++) {
    const n = list[i];
    for (const dir of [1, -1]) {
      const d = move(n, dir, 0, 0);
      if (d) n.out.push(d);
      const far = d && Math.abs(d.to.x - n.x) > 80 && Math.abs(d.to.y - n.y) < 90;
      if (far && !broken(n.x, n.y, dir)) continue;
      for (const [run, angle, power] of [[15, 50, 70], [70, 50, 70], [130, 45, 70], [0, 75, 100], [60, 65, 100], [15, 55, 100]]) { const h = move(n, dir, run, angle, power); if (h) n.out.push(h); }
    }
  }
  // From the middle backwards: how long from each place.
  for (const n of list) if (n.goal) n.cost = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (const n of list) for (const o of n.out) if (o.to.cost + o.ticks < n.cost) { n.cost = o.to.cost + o.ticks; n.next = o.to; changed = true; }
  }
  const traps = [];
  for (const n of list) {
    if (n.cost < Infinity) continue;
    const near = traps.find((q) => Math.abs(q.x - n.x) < 400 && Math.abs(q.y - n.y) < 250);
    if (near) near.n++;
    else traps.push({ x: n.x, y: n.y, n: 1 });
  }
  // Which of the starts used together can see each other, by number of players.
  const seen = [];
  for (let c = 2; c <= 8; c++) {
    const at = startsFor(map, c);
    for (let i = 0; i < c; i++) for (let j = 0; j < i; j++) {
      const eye = (k) => [at[k * 2], surfaceBelow(t, at[k * 2], at[k * 2 + 1]) - 60];
      if (rayGround(t, ...eye(i), ...eye(j)) < 0) seen.push(c + ' players: ' + at[j * 2] + ' and ' + at[i * 2]);
    }
  }
  const levels = {};
  for (const n of list) (levels[Math.floor(n.x / 500)] ??= new Set()).add(Math.round(n.y / 250));
  return {
    places: list.length,
    rounds: starts.map((n) => (n.cost / 1200).toFixed(1)),
    seen,
    traps: traps.map((q) => q.x + ',' + q.y + ' (' + q.n + ')'),
    levels: Object.keys(levels).map((k) => levels[k].size).join(' '),
  };
}

export function timings(id, runs) {
  const map = mapById(id);
  const best = (fn) => { let b = Infinity; for (let i = 0; i < runs; i++) { const t0 = performance.now(); fn(); b = Math.min(b, performance.now() - t0); } return b; };
  const many = holes(map, 5, 200);
  const t = buildTerrain(map, 7, []);
  let bytes = 0;
  for (const v of Object.values(t)) if (ArrayBuffer.isView(v)) bytes += v.byteLength;
  return { bytes, perCell: bytes / (t.w * t.h), build: best(() => buildTerrain(map, 7, [])), rebuild: best(() => buildTerrain(map, 5, many)) };
}

const SKY = [[0, '#050a1c'], [0.35, '#0c2148'], [0.62, '#1a5f74'], [0.8, '#7a5a8e'], [0.9, '#e5805e'], [1, '#2a3350']];

export function draw(id, seed, kind) {
  const map = mapById(id);
  const carves = kind === 'holes' ? holes(map, seed, 60) : [];
  const t = buildTerrain(map, seed, carves);
  // The ground before caves were cut and holes were made: where that was solid, the back wall shows.
  const none = [0, 0, 0, 0];
  const whole = buildTerrain({ ...map, pieces: map.pieces.map((p) => (p.mat === AIR ? { ...p, top: none, bottom: none } : p)) }, seed, []);
  const head = kind === 'plain' ? 0 : 34;
  const c = document.createElement('canvas');
  c.width = t.w;
  c.height = t.h + head;
  document.body.append(c);
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, head, 0, c.height);
  for (const [at, col] of SKY) sky.addColorStop(at, col);
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);

  const img = new ImageData(t.w, t.h);
  const px = img.data;
  const put = (i, r, gg, b, a) => { px[i * 4] = r; px[i * 4 + 1] = gg; px[i * 4 + 2] = b; px[i * 4 + 3] = a; };
  const plain = kind === 'plain';
  for (let x = 0; x < t.w; x++) {
    let roof = false;
    for (let y = 0; y < t.h; y++) {
      const i = y * t.w + x;
      const m = t.mat[i];
      if (m !== AIR) {
        roof = true;
        let lit = 0;
        for (let k = 1; k <= 3 && lit === 0; k++) if (y - k >= 0 && t.mat[i - k * t.w] === AIR) lit = 4 - k;
        if (lit > 0) put(i, 90 + lit * 30, 130 + lit * 32, 150 + lit * 32, 255);
        else if (m === GIRDER) put(i, 84, 102, 140, 255);
        else if (plain) put(i, 14, 20, 38, 255);
        else if (m === ANCHOR) put(i, 70, 80, 120, 255);
        else if (m === DIRT) put(i, 58, 44, 44, 255);
        else put(i, 26, 34, 56, 255);
      } else if (whole.mat[i] !== AIR && roof) put(i, 44, 66, 84, 235);
      else if (whole.mat[i] === AIR) roof = false;
    }
  }
  const layer = document.createElement('canvas');
  layer.width = t.w;
  layer.height = t.h;
  layer.getContext('2d').putImageData(img, 0, 0);
  g.drawImage(layer, 0, head);
  if (plain) return;

  g.save();
  g.translate(0, head);
  g.scale(0.5, 0.5);
  g.font = 'bold 34px Consolas, monospace';
  // The safe area of every round.
  const plan = map.ruinPlan ?? [];
  g.setLineDash([18, 14]);
  g.lineWidth = 3;
  plan.forEach((s, r) => {
    const was = plan[r - 1] ?? { left: 0, right: map.w, floor: map.h };
    g.strokeStyle = g.fillStyle = 'hsl(' + (190 - (r * 170) / Math.max(1, plan.length - 1)) + ' 90% 65%)';
    const mark = (x0, y0, x1, y1, tx, ty) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.fillText(String(r + 1), tx, ty); };
    if (s.left > was.left) mark(s.left, 0, s.left, map.h, s.left + 6, map.h - 12);
    if (s.right < was.right) mark(s.right, 0, s.right, map.h, s.right - 26, map.h - 12);
    if (s.floor < was.floor) mark(0, s.floor, map.w, s.floor, 10, s.floor - 6);
  });
  g.setLineDash([]);

  // The starts: a settled starter rig at each of the eight, its room to grow, and who uses it.
  const w = createWorld({ terrain: t });
  const n = map.starts.length / 2;
  for (let i = 0; i < n; i++) {
    const x = map.starts[i * 2];
    const ground = surfaceBelow(t, x, map.starts[i * 2 + 1]);
    addRig(w, starterRig(i, x, Math.round(ground) - 41));
    g.strokeStyle = 'rgba(255,255,255,.22)';
    g.lineWidth = 2;
    g.strokeRect(x - 150, ground - 302, 300, 300);
    const users = [2, 3, 4, 5, 6, 7, 8].filter((c) => { const s = startsFor(map, c); for (let k = 0; k < s.length; k += 2) if (s[k] === x && s[k + 1] === map.starts[i * 2 + 1]) return true; return false; });
    g.fillStyle = '#ffd98a';
    g.fillText((i + 1) + ': ' + users.join(' '), x - 145, ground - 268);
  }
  for (let i = 0; i < 150; i++) step(w);
  g.lineWidth = 5;
  g.strokeStyle = '#ffe7b0';
  g.beginPath();
  for (let b = 0; b < w.nb; b++) {
    if (w.bBroken[b]) continue;
    g.moveTo(w.jx[w.bA[b]], w.jy[w.bA[b]]);
    g.lineTo(w.jx[w.bB[b]], w.jy[w.bB[b]]);
  }
  g.stroke();
  g.restore();
  g.fillStyle = '#04060f';
  g.fillRect(0, 0, c.width, head);
  g.fillStyle = '#cfe6f2';
  g.font = '18px Consolas, monospace';
  g.fillText(map.name + '   ' + map.w + ' x ' + map.h + '   ' + map.ruin + '   seed ' + seed + (carves.length ? '   after 60 random holes' : '') + '   dashed: safe area when that round starts   boxes: starts and the player counts that use them', 12, 23);
}
`;

const run = (file, list) => new Promise((resolve) => {
  execFile(process.execPath, [file, ...list], { cwd: root }, (err, stdout, stderr) => resolve({ ok: !err, text: (stdout + stderr).trim() }));
});

const dir = mkdtempSync(join(tmpdir(), 'rrr-maps-'));
let failed = false;
try {
  const stdin = { contents: entry, resolveDir: root, loader: 'ts' };
  await build({ stdin, bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'node.mjs'), logLevel: 'warning' });
  await build({ stdin, bundle: true, format: 'iife', globalName: 'rrrMaps', platform: 'browser', outfile: join(dir, 'page.js'), logLevel: 'warning' });
  const { ids, timings } = await import(pathToFileURL(join(dir, 'node.mjs')).href);
  writeFileSync(join(dir, 'routes.mjs'), `import { headroom, routes } from './node.mjs';\nconst [id, seed, holes, grown] = process.argv.slice(2);\nconsole.log(JSON.stringify({ ...routes(id, Number(seed), Number(holes), grown === '1'), high: grown === '1' ? headroom(id, Number(seed)) : [] }));\n`);
  const maps = ids(args.includes('--all') || wanted.length > 0).filter((m) => wanted.length === 0 || wanted.includes(m.id));

  console.log('Building the ground (limit 300 ms), and again with 200 holes (limit 500 ms). The limits count for the maps of the game.');
  const game = ids(false).map((m) => m.id);
  for (const m of maps) {
    const r = timings(m.id, 5);
    const ok = !game.includes(m.id) || (r.build < 300 && r.rebuild < 500);
    if (!ok) failed = true;
    console.log(`  ${m.id.padEnd(14)} ${`${m.w} x ${m.h}`.padEnd(12)} ${r.build.toFixed(0).padStart(4)} ms ${r.rebuild.toFixed(0).padStart(5)} ms${(r.bytes / 1048576).toFixed(1).padStart(6)} MB (${r.perCell.toFixed(2)} bytes per cell)${ok ? '' : '   TOO SLOW'}`);
  }

  const routeArg = args.find((a) => a.startsWith('--routes'));
  if (routeArg) {
    const holeCount = Number(routeArg.split('=')[1]) || 0;
    console.log(`Ways of a starter rig from starts 1 to 8 to the middle${holeCount ? ` after ${holeCount} random holes` : ''}, in rounds of 20 s:`);
    await Promise.all(maps.filter((m) => game.includes(m.id)).map(async (m) => {
      const r = await run(join(dir, 'routes.mjs'), [m.id, String(seed), String(holeCount)]);
      if (!r.ok) { failed = true; console.log(`  ${m.id} FAILED ${r.text}`); return; }
      const v = JSON.parse(r.text);
      if (v.rounds.includes('Infinity')) failed = true;
      console.log(`  ${m.id.padEnd(10)} ${v.rounds.join('  ')}   (${v.places} places)\n    levels reached per 500 units: ${v.levels}\n    no way on from: ${v.traps.join('  ') || 'nowhere'}\n    starts in sight of each other: ${v.seen.join(', ') || 'none'}`);
    }));
  }

  if (routeArg) {
    console.log('A grown rig, 200 wide and 220 high: its ways in rounds, and the free height from each start to the middle (260 wanted, 320 from one of them):');
    await Promise.all(maps.filter((m) => game.includes(m.id)).map(async (m) => {
      const r = await run(join(dir, 'routes.mjs'), [m.id, String(seed), '0', '1']);
      if (!r.ok) { failed = true; console.log(`  ${m.id} FAILED ${r.text}`); return; }
      const v = JSON.parse(r.text);
      // Quarry's fourth start is in its hall, a side passage: from there a grown rig has to shoot its way or wait for the winch.
      const road = v.high.filter((_, i) => !(m.id === 'quarry' && i === 3));
      if (v.rounds.some((x, i) => x === 'Infinity' && !(m.id === 'quarry' && i === 3)) || Math.min(...road) < 260 || Math.max(...v.high) < 320) failed = true;
      console.log(`  ${m.id.padEnd(10)} ${v.rounds.map((x) => (x === 'Infinity' ? 'none' : x)).join('  ')}   (${v.places} places)\n    free height: ${v.high.join('  ')}`);
    }));
  }

  const script = readFileSync(join(dir, 'page.js'));
  const page = `<!DOCTYPE html><meta charset="utf-8"><title>map</title><style>html,body{margin:0;background:#04060f;overflow:hidden}canvas{display:block}</style><body>
    <script src="/page.js"></script><script>const q = new URLSearchParams(location.search); rrrMaps.draw(q.get('map'), Number(q.get('seed')), q.get('kind'));</script>`;
  const server = createServer((req, res) => {
    if (req.url === '/page.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(script); return; }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const out = join(root, 'explore', 'maps');
  mkdirSync(out, { recursive: true });
  // One map at a time, its three pictures side by side: enough to be quick without choking the PC.
  for (const m of args.includes('--no-pictures') ? [] : maps) {
    const shots = [['', ''], ['-holes', 'holes'], ['-plain', 'plain']].map(async ([suffix, kind]) => {
      const w = Math.ceil(m.w / 2);
      const h = Math.ceil(m.h / 2) + (kind === 'plain' ? 0 : 34);
      const file = join(out, `${m.id}${suffix}.png`);
      const shoot = () => run(join(root, 'tools', 'realshot.mjs'), [`${base}?map=${m.id}&seed=${seed}&kind=${kind}`, file, '4000', String(w), String(h)]);
      let r = await shoot();
      // On a busy computer the browser sometimes does not start in time.
      if (!r.ok) r = await shoot();
      const clean = r.ok && r.text.includes('No page errors.');
      if (!clean) failed = true;
      console.log(clean ? `  drawn: ${file}` : `  FAILED ${file}\n${r.text}`);
    });
    await Promise.all(shots);
  }
  server.close();
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
}
process.exit(failed ? 1 : 0);
