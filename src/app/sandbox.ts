// A rough page for feeling the physics: plain lines and circles, no art. Not part of the game.
// Open sandbox.html. Keys: A / D drive, W or space hop, B brace, F fire, P pause, . one tick,
// 1-8 choose the rig to steer. Drag to move the view, wheel or + / - to zoom, click to use the tool.
//
// For screenshots and checks the address can set things up:
//   ?rig=tower&map=flat&run=600       preset, map, ticks to run before the first picture
//   &blast=cannon:120:-80:300         a blast of that shell at x, y (relative to the first Core) at a tick
//   &shot=cannon:0:80:300             the first rig fires that way (angle, power) at a tick
//   &drive=1:60:400                   the first rig drives (direction, from tick, to tick)
//   &zoom=2&loads=0&freeze=1          view, load colours off, stop after `run`
//   ?selftest=1                       runs the fixed battle and leaves its result in window.__rrr

import { DIRT, GIRDER, PARTS, ROCK, SHELLS, shellIndex } from '../sim/constants';
import { atan2Deg } from '../sim/fixed';
import { MAPS, mapById } from '../sim/maps';
import {
  EV, EV_STRIDE, F_CORE, F_DEAD, F_DEBRIS, F_RUBBLE, F_WHEEL, addRig, createWorld, eject, explodeAt, fire, hashWorld, hop,
  launch, restLoads, setControls, step,
} from '../sim/physics';
import type { World } from '../sim/physics';
import { bigRig, bridgeRig, crawlerRig, starterRig, towerRig } from '../sim/presets';
import { runBattle } from '../sim/scenarios';
import { surfaceBelow } from '../sim/terrain';
import { CELL, TICK_RATE } from '../sim/types';
import type { Rig } from '../sim/types';

type Maker = (seat: number, x: number, y: number) => Rig;
const goodTower: Maker = (s, x, y): Rig => towerRig(s, x, y, true);
const badTower: Maker = (s, x, y): Rig => towerRig(s, x, y, false);
const PRESETS: Record<string, { name: string; make: Maker[] }> = {
  starter: { name: 'Starter', make: [starterRig] },
  tower: { name: 'Good tower', make: [goodTower] },
  badtower: { name: 'Bad tower (no bracing)', make: [badTower] },
  bridge: { name: 'Bridge', make: [bridgeRig] },
  crawler: { name: 'Crawler', make: [crawlerRig] },
  big: { name: 'Big rig (200 beams)', make: [bigRig] },
  eight: {
    name: 'Eight rigs',
    make: [starterRig, goodTower, crawlerRig, bigRig, badTower, crawlerRig, bigRig, starterRig],
  },
  eightbig: { name: 'Eight big rigs', make: [bigRig, bigRig, bigRig, bigRig, bigRig, bigRig, bigRig, bigRig] },
};

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const ctx = canvas.getContext('2d')!;
const hud = $('hud');
const rigSel = $<HTMLSelectElement>('rig');
const mapSel = $<HTMLSelectElement>('map');
const toolSel = $<HTMLSelectElement>('tool');
const whoSel = $<HTMLSelectElement>('who');
const powerIn = $<HTMLInputElement>('power');

for (const [id, p] of Object.entries(PRESETS)) rigSel.add(new Option(p.name, id));
mapSel.add(new Option('Flat floor', 'flat'));
for (const m of MAPS) mapSel.add(new Option(m.name, m.id));
toolSel.add(new Option('Move the view', 'pan'));
for (const s of SHELLS) if (s.id !== 'bomblet' && s.id !== 'pellet') toolSel.add(new Option(`Blast: ${s.id}`, `blast:${s.id}`));
toolSel.add(new Option("Shoot: the rig's own gun", 'gun'));
for (const s of SHELLS) if (s.id !== 'bomblet') toolSel.add(new Option(`Shoot: ${s.id}`, `shoot:${s.id}`));
rigSel.value = params.get('rig') ?? 'tower';
mapSel.value = params.get('map') ?? 'proving';
toolSel.value = params.get('tool') ?? 'blast:cannon';

let world: World = createWorld({ floorY: 0 });
let rigs: Rig[] = [];
let paused = false;
let showLoads = params.get('loads') !== '0';
let follow = true;
let who = 0;
let zoom = Number(params.get('zoom')) || 1.6;
let camX = 0;
let camY = 0;
let ground: HTMLCanvasElement | null = null;
let drive = 0;
let brace = false;
let stepMs = 0;
let worstMs = 0;
const flashes: { x: number; y: number; r: number; age: number; kind: number }[] = [];
let snaps = 0;

function paintGround(x0: number, y0: number, x1: number, y1: number): void {
  const t = world.terrain;
  if (!t || !ground) return;
  x0 = Math.max(0, Math.floor(x0 / CELL));
  y0 = Math.max(0, Math.floor(y0 / CELL));
  x1 = Math.min(t.w, Math.ceil(x1 / CELL));
  y1 = Math.min(t.h, Math.ceil(y1 / CELL));
  if (x1 <= x0 || y1 <= y0) return;
  const g = ground.getContext('2d')!;
  const img = g.createImageData(x1 - x0, y1 - y0);
  const d = img.data;
  let o = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++, o += 4) {
      const i = y * t.w + x;
      // The same surface the physics uses: where the smoothed density passes the half-way mark.
      const den = t.den[i]!;
      if (den < 13) continue;
      const m = t.mat[i]!;
      const edge = den < 17 ? 1.25 : 1;
      let r = 92, gr = 66, b = 48;
      if (m === ROCK) { r = 86; gr = 84; b = 96; } else if (m === GIRDER) { r = 150; gr = 84; b = 50; } else if (m !== DIRT && m !== 0) { r = 40; gr = 44; b = 70; }
      d[o] = r * edge; d[o + 1] = gr * edge; d[o + 2] = b * edge; d[o + 3] = 255;
    }
  }
  g.putImageData(img, x0, y0);
}

function reset(): void {
  const mapId = mapSel.value;
  const preset = PRESETS[rigSel.value] ?? PRESETS.tower!;
  world = mapId === 'flat' ? createWorld({ floorY: 0 }) : createWorld({ map: mapId, seed: Number(params.get('seed')) || 7, wind: Number(params.get('wind')) || 0 });
  rigs = [];
  const t = world.terrain;
  const starts = t ? mapById(mapId).starts : [];
  for (let seat = 0; seat < preset.make.length; seat++) {
    let x = seat * 420;
    let y = 0;
    if (t) {
      x = starts[seat * 2]!;
      y = surfaceBelow(t, x, starts[seat * 2 + 1]!);
    }
    const rig = preset.make[seat]!(seat, x, 0);
    // Stand it so that its lowest point just touches the ground.
    let low = 20 + 2.5;
    for (const p of rig.parts) if (p.kind === 'wheel') low = Math.max(low, (Math.floor(p.at / 256) - 128) * 10 + 8);
    for (const bm of rig.beams) low = Math.max(low, (Math.floor(bm.a / 256) - 128) * 10 + 2.5, (Math.floor(bm.b / 256) - 128) * 10 + 2.5);
    rig.y = Math.round(y - low - 0.5);
    rigs.push(rig);
    addRig(world, rig);
  }
  whoSel.length = 0;
  for (let i = 0; i < rigs.length; i++) whoSel.add(new Option(`Rig ${i + 1}`, String(i)));
  who = 0;
  flashes.length = 0;
  snaps = 0;
  worstMs = 0;
  if (t) {
    ground = document.createElement('canvas');
    ground.width = t.w;
    ground.height = t.h;
    paintGround(0, 0, t.w * CELL, t.h * CELL);
  } else {
    ground = null;
  }
  const core = world.rigCore[0]!;
  camX = world.jx[core]!;
  camY = world.jy[core]! - 60;
}

function script(): void {
  // Things the address asked for at fixed ticks.
  const now = world.tick;
  for (const spec of params.getAll('blast')) {
    const [kind, x, y, at] = spec.split(':');
    if (Number(at) === now) explodeAt(world, rigs[0]!.x + Number(x), rigs[0]!.y + Number(y), shellIndex(kind!), -1);
  }
  for (const spec of params.getAll('shot')) {
    const [kind, angle, power, at] = spec.split(':');
    if (Number(at) !== now) continue;
    const part = rigs[0]!.parts.find((p) => PARTS.find((r) => r.id === p.kind)?.shell === kind);
    if (part) fire(world, 0, part.at, Number(angle), Number(power));
  }
  for (const spec of params.getAll('drive')) {
    const [dir, from, to] = spec.split(':');
    if (Number(from) === now) setControls(world, 0, Number(dir), false);
    if (Number(to) === now) setControls(world, 0, 0, false);
  }
  for (const spec of params.getAll('hop')) {
    const [angle, power, at] = spec.split(':');
    if (Number(at) === now) hop(world, 0, Number(angle), Number(power));
  }
}

function tick(): void {
  script();
  const t0 = performance.now();
  step(world);
  stepMs = stepMs * 0.95 + (performance.now() - t0) * 0.05;
  worstMs = Math.max(worstMs, performance.now() - t0);
  const ev = world.events;
  for (let i = 0; i < world.nev; i++) {
    const o = i * EV_STRIDE;
    const kind = ev[o]!;
    if (kind === EV.CARVE) paintGround(ev[o + 3]!, ev[o + 4]!, ev[o + 5]!, ev[o + 6]!);
    else if (kind === EV.EXPLOSION) flashes.push({ x: ev[o + 1]!, y: ev[o + 2]!, r: Math.max(8, ev[o + 3]!), age: 0, kind });
    else if (kind === EV.SNAP) { snaps++; flashes.push({ x: ev[o + 1]!, y: ev[o + 2]!, r: 5, age: 0, kind }); } else if (kind === EV.EMP) flashes.push({ x: ev[o + 1]!, y: ev[o + 2]!, r: ev[o + 3]!, age: 0, kind });
  }
}

function loadColour(load: number): string {
  // Squeezed runs green - yellow - red, pulled runs blue - violet - red. Grey when idle.
  const a = Math.min(1, Math.abs(load));
  if (a < 0.03) return '#8c8aa6';
  const hue = load < 0 ? 130 - 130 * a : 200 + 150 * a;
  return `hsl(${hue} 85% ${48 + 14 * a}%)`;
}
const MAT_COLOUR = ['#c9a36b', '#9fb0c8', '#b9b3a6', '#e8e2c8', '#6d86a8', '#c86d8a', '#ffd27a'];
const MAT_WIDTH = [2, 2.4, 3.6, 0.9, 4, 4, 2.6];

function draw(alpha: number): void {
  const w = world;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  const px = (j: number): number => w.jpx[j]! + (w.jx[j]! - w.jpx[j]!) * alpha;
  const py = (j: number): number => w.jpy[j]! + (w.jy[j]! - w.jpy[j]!) * alpha;
  if (follow && w.nr > 0) {
    const core = w.rigCore[who]!;
    camX += (px(core) - camX) * 0.1;
    camY += (py(core) - 60 - camY) * 0.1;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#141032';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, canvas.width / 2 - camX * zoom * dpr, canvas.height / 2 - camY * zoom * dpr);
  if (ground) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ground, 0, 0, ground.width * CELL, ground.height * CELL);
  }
  if (w.floorY < 1e9) {
    ctx.fillStyle = '#5c4230';
    ctx.fillRect(camX - 4000, w.floorY, 8000, 400);
  }
  ctx.lineCap = 'round';
  for (let b = 0; b < w.nb; b++) {
    if (w.bBroken[b]) continue;
    const a = w.bA[b]!;
    const c = w.bB[b]!;
    const debris = (w.jFlags[a]! & F_DEBRIS) !== 0;
    const mat = w.bMat[b]!;
    ctx.strokeStyle = showLoads && !debris ? loadColour(w.bLoad[b]!) : MAT_COLOUR[mat]!;
    ctx.globalAlpha = debris ? 0.45 : 1 - 0.5 * w.bWear[b]!;
    ctx.lineWidth = MAT_WIDTH[mat]!;
    ctx.beginPath();
    ctx.moveTo(px(a), py(a));
    ctx.lineTo(px(c), py(c));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let j = 0; j < w.nj; j++) {
    const f = w.jFlags[j]!;
    if (f & F_DEAD) continue;
    const x = px(j);
    const y = py(j);
    if (f & F_CORE) {
      const rig = w.jRig[j]!;
      ctx.fillStyle = `hsl(${40 * w.rigHp[rig]!} 90% 58%)`;
      ctx.beginPath();
      ctx.arc(x, y, w.jr[j]!, 0, 6.2832);
      ctx.fill();
      ctx.strokeStyle = rig === who ? '#ffffff' : '#1a1036';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (f & F_WHEEL) {
      ctx.strokeStyle = '#d8d2c0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, w.jr[j]! - 1, 0, 6.2832);
      // A spoke that turns as the wheel rolls.
      const turn = x / w.jr[j]!;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(turn) * (w.jr[j]! - 1), y + Math.sin(turn) * (w.jr[j]! - 1));
      ctx.stroke();
    } else if (f & F_RUBBLE) {
      ctx.fillStyle = '#7a5a44';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    } else {
      ctx.fillStyle = f & F_DEBRIS ? '#6a6880' : '#e9e4d0';
      ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    }
    const part = w.jPart[j]!;
    if (part >= 0 && !(f & F_WHEEL)) {
      const row = PARTS[part]!;
      const facing = (w.jPartFacing[j]! * Math.PI) / 180;
      ctx.strokeStyle = f & F_DEBRIS ? '#6a6880' : '#ff9d8f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, row.r - 1, 0, 6.2832);
      if (row.shell) { ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(facing) * (row.r + 7), y - Math.sin(facing) * (row.r + 7)); }
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#fff4c2';
  ctx.strokeStyle = 'rgba(255, 244, 194, 0.5)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < w.ns; i++) {
    if (!w.shLive[i]) continue;
    const x = w.shPX[i]! + (w.shX[i]! - w.shPX[i]!) * alpha;
    const y = w.shPY[i]! + (w.shY[i]! - w.shPY[i]!) * alpha;
    ctx.beginPath();
    ctx.moveTo(w.shPX[i]!, w.shPY[i]!);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i]!;
    const life = f.kind === EV.SNAP ? 14 : 22;
    if (++f.age > life) { flashes.splice(i, 1); continue; }
    ctx.globalAlpha = 1 - f.age / life;
    ctx.strokeStyle = f.kind === EV.SNAP ? '#ffffff' : f.kind === EV.EMP ? '#7fd4ff' : '#ffb45e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * (0.3 + (0.7 * f.age) / life), 0, 6.2832);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  let awake = 0;
  for (let i = 0; i < w.nroot; i++) if (w.bodyAwake[w.roots[i]!]) awake++;
  const core = w.nr > 0 ? w.rigCore[who]! : 0;
  hud.textContent =
    `tick ${w.tick}   ${(w.tick / TICK_RATE).toFixed(1)} s   step ${stepMs.toFixed(2)} ms (worst ${worstMs.toFixed(1)})\n` +
    `pieces ${w.nroot} (${awake} awake)   beams ${w.nb}   snapped ${snaps}   shells ${w.ns}\n` +
    (w.nr > 0 ? `rig ${who + 1}: Core ${(w.rigHp[who]! * 100).toFixed(0)}%${w.rigOut[who] ? ' OUT' : ''}  at ${w.jx[core]!.toFixed(0)}, ${w.jy[core]!.toFixed(0)}` : '');
}

function toWorld(e: { clientX: number; clientY: number }): [number, number] {
  return [(e.clientX - canvas.clientWidth / 2) / zoom + camX, (e.clientY - canvas.clientHeight / 2) / zoom + camY];
}

function useTool(x: number, y: number): void {
  const tool = toolSel.value;
  const power = Number(powerIn.value);
  if (tool.startsWith('blast:')) {
    explodeAt(world, x, y, shellIndex(tool.slice(6)), -1);
    return;
  }
  if (world.nr === 0) return;
  const core = world.rigCore[who]!;
  if (tool === 'gun') {
    const part = rigs[who]!.parts.find((p) => PARTS.find((r) => r.id === p.kind)?.shell !== undefined);
    if (!part) return;
    const j = world.rigKeys[who]!.get(part.at)!;
    fire(world, who, part.at, atan2Deg(-(y - world.jy[j]!), x - world.jx[j]!), power, 45);
  } else if (tool.startsWith('shoot:')) {
    const kind = shellIndex(tool.slice(6));
    const sx = world.jx[core]!;
    const sy = world.jy[core]! - 40;
    const d = Math.hypot(x - sx, y - sy) || 1;
    const speed = (SHELLS[kind]!.speed * power) / 100;
    launch(world, kind, sx, sy, ((x - sx) / d) * speed, ((y - sy) / d) * speed, who, SHELLS[kind]!.split > 0 ? 45 : 0);
  }
}

function fireOwn(): void {
  const part = rigs[who]?.parts.find((p) => PARTS.find((r) => r.id === p.kind)?.shell !== undefined);
  if (part) fire(world, who, part.at, part.facing === 180 ? 150 : 30, Number(powerIn.value), 45);
}

// --- controls ---------------------------------------------------------------------------------
function capture(el: HTMLElement, e: PointerEvent): void {
  // Keeps the drag or the held button alive when the finger slides off. (Fails for made-up events of tests.)
  try { el.setPointerCapture(e.pointerId); } catch { /* not a real pointer */ }
}
const setOn = (id: string, on: boolean): void => { $(id).classList.toggle('on', on); };
function applyControls(): void {
  if (world.nr > 0) setControls(world, who, drive, brace);
  setOn('left', drive < 0);
  setOn('right', drive > 0);
  setOn('brace', brace);
}
$('reset').onclick = reset;
rigSel.onchange = reset;
mapSel.onchange = reset;
whoSel.onchange = (): void => { who = Number(whoSel.value); };
$('pause').onclick = (): void => { paused = !paused; setOn('pause', paused); };
$('step').onclick = (): void => { paused = true; setOn('pause', true); tick(); };
$('loads').onclick = (): void => { showLoads = !showLoads; setOn('loads', showLoads); };
$('follow').onclick = (): void => { follow = !follow; setOn('follow', follow); };
$('hop').onclick = (): void => { hop(world, who, drive > 0 ? 60 : drive < 0 ? 120 : 90, Number(powerIn.value)); };
$('fire').onclick = fireOwn;
$('eject').onclick = (): void => { eject(world, who, 90); };
$('brace').onclick = (): void => { brace = !brace; applyControls(); };
$('zin').onclick = (): void => { zoom = Math.min(8, zoom * 1.25); };
$('zout').onclick = (): void => { zoom = Math.max(0.1, zoom / 1.25); };
for (const [id, dir] of [['left', -1], ['right', 1]] as const) {
  const b = $(id);
  b.onpointerdown = (e): void => { capture(b, e); drive = dir; applyControls(); };
  b.onpointerup = b.onpointercancel = (): void => { drive = 0; applyControls(); };
}
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'a' || k === 'arrowleft') { drive = -1; applyControls(); } else if (k === 'd' || k === 'arrowright') { drive = 1; applyControls(); } else if (k === 'w' || k === ' ' || k === 'arrowup') $('hop').click();
  else if (k === 'b') $('brace').click();
  else if (k === 'f') fireOwn();
  else if (k === 'p') $('pause').click();
  else if (k === '.') $('step').click();
  else if (k === 'h') hud.textContent += `\nhash ${hashWorld(world)}`;
  else if (k >= '1' && k <= '8' && Number(k) <= world.nr) { who = Number(k) - 1; whoSel.value = String(who); }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if ((k === 'a' || k === 'arrowleft') && drive < 0) { drive = 0; applyControls(); }
  if ((k === 'd' || k === 'arrowright') && drive > 0) { drive = 0; applyControls(); }
});
window.addEventListener('blur', () => { drive = 0; applyControls(); });

// One pointer drags the view, or uses the tool if it did not move (a click, a tap); two pointers zoom.
const pointers = new Map<number, { x: number; y: number; moved: number }>();
let pinch = 0;
canvas.onpointerdown = (e): void => {
  capture(canvas, e);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0 });
  pinch = 0;
};
canvas.onpointermove = (e): void => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.moved += Math.abs(dx) + Math.abs(dy);
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    if (pinch > 0) zoom = Math.max(0.1, Math.min(8, (zoom * d) / pinch));
    pinch = d;
  } else if (p.moved > 6) {
    follow = false;
    setOn('follow', false);
    camX -= dx / zoom;
    camY -= dy / zoom;
  }
};
canvas.onpointerup = canvas.onpointercancel = (e): void => {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (p && p.moved <= 6 && e.type === 'pointerup' && toolSel.value !== 'pan') useTool(...toWorld(e));
};
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = Math.max(0.1, Math.min(8, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// --- start ------------------------------------------------------------------------------------
interface Probe { hash?: string; selftest?: unknown; rest?: unknown; snaps?: number; state?: () => unknown }
const probe: Probe = {};
(window as unknown as { __rrr: Probe }).__rrr = probe;

probe.state = (): unknown => ({
  tick: world.tick, holes: world.newCarves.length, shells: world.ns, rigs: world.nr, who, paused, zoom, follow, showLoads,
  drive: world.nr > 0 ? world.rigDrive[who] : 0, brace: world.nr > 0 ? world.rigBrace[who] : 0, out: world.nr > 0 ? world.rigOut[who] : 0,
  hopping: world.nr > 0 ? world.rigHop[who] : 0, map: mapSel.value, rig: rigSel.value, beams: world.nb,
});

if (params.get('selftest')) {
  const t0 = performance.now();
  const result = runBattle();
  probe.selftest = { ...result, ms: Math.round(performance.now() - t0), agent: navigator.userAgent };
  document.body.textContent = JSON.stringify(probe.selftest);
} else {
  reset();
  const run = Number(params.get('run')) || 0;
  for (let i = 0; i < run; i++) tick();
  probe.hash = hashWorld(world);
  probe.snaps = snaps;
  if (rigs[0]) {
    const rest = restLoads(rigs[0]);
    probe.rest = { moved: rest.moved, stable: rest.stable };
  }
  if (params.get('freeze')) paused = true;
  setOn('pause', paused);
  if (params.get('cx')) { follow = false; camX = Number(params.get('cx')); camY = Number(params.get('cy')); setOn('follow', false); }
  let last = performance.now();
  let owed = 0;
  const frame = (now: number): void => {
    owed += Math.min(100, now - last);
    last = now;
    const dt = 1000 / TICK_RATE;
    if (paused) owed = 0;
    let n = 0;
    while (owed >= dt && n < 4) { tick(); owed -= dt; n++; }
    if (n === 4) owed = 0;
    draw(paused ? 1 : owed / dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
