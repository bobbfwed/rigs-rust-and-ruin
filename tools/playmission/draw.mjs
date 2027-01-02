// Pictures of a mission: the world, a rig on its grid, and the film strip of a try. Clear before pretty.

import { coloursOf, namesOf } from './eyes.mjs';
import { Paint, rgb } from './paint.mjs';

const SKY = '#e8eef4', INK = '#14161c', PLATE = '#ffffff';
const GROUND = [null, rgb('#a98258'), rgb('#7b818d'), rgb('#d98a2b'), rgb('#2c2c36')];
const GROUND2 = [null, rgb('#9c764d'), rgb('#676d79'), rgb('#8a4f0c'), rgb('#56566a')];
const EDGE = rgb('#3c2c1c');
export const MATS = { timber: '#c8862c', steel: '#2f62b8', stone: '#8d8d8d', cable: '#222222', plate: '#128a80', reactive: '#c2329a', cradle: '#30343e' };
const THICK = { timber: 3, steel: 3, stone: 4.5, cable: 1, plate: 5, reactive: 5, cradle: 2.4 };
const YOU = '#0a7a2f', FOE = '#c01818', FRIEND = '#1b57c9';
const RAD = Math.PI / 180;

/** A window onto the world: `k` pixels a unit, the point (x0, y0) of the world at (px, py) of the picture. */
export const camera = (x0, y0, k, px, py, pw, ph) => ({ x0, y0, k, px, py, pw, ph, sx: (x) => px + (x - x0) * k, sy: (y) => py + (y - y0) * k, w: pw / k, h: ph / k });

function drawGround(p, cam, t) {
  const { mat, w, h } = t;
  for (let y = cam.py; y < cam.py + cam.ph; y++) {
    const wy = cam.y0 + (y + 0.5 - cam.py) / cam.k, cy = Math.floor(wy / 2), up = Math.floor((wy - 1.6 / cam.k) / 2);
    if (cy < 0 || cy >= h) { if (cy >= h) for (let x = cam.px; x < cam.px + cam.pw; x++) p.dot(x, y, [60, 30, 40], 1); continue; }
    for (let x = cam.px; x < cam.px + cam.pw; x++) {
      const wx = cam.x0 + (x + 0.5 - cam.px) / cam.k, cx = Math.floor(wx / 2);
      if (cx < 0 || cx >= w) { p.dot(x, y, [200, 205, 212], 1); continue; }
      const m = mat[cy * w + cx];
      if (m === 0) continue;
      const a = x + y, b = x - y + 100000;
      const second = m === 1 ? (x * 7 + y * 13) % 41 === 0 : m === 2 ? a % 14 < 2 : m === 3 ? a % 12 < 2 || b % 12 < 2 : a % 8 < 3;
      const top = up < 0 || mat[up * w + cx] === 0;
      p.dot(x, y, top ? EDGE : second ? GROUND2[m] : GROUND[m], 1);
    }
  }
}

function drawGrid(p, cam, bottomLabels = true) {
  const step = [20, 50, 100, 200, 500, 1000].find((s) => s * cam.k >= 46) ?? 2000;
  for (let x = Math.ceil(cam.x0 / step) * step; x <= cam.x0 + cam.w; x += step) { p.box(Math.round(cam.sx(x)), cam.py, 1, cam.ph, '#2a4a7a', 0.22); }
  for (let y = Math.ceil(cam.y0 / step) * step; y <= cam.y0 + cam.h; y += step) { p.box(cam.px, Math.round(cam.sy(y)), cam.pw, 1, '#2a4a7a', 0.22); }
  return () => {
    for (let x = Math.ceil(cam.x0 / step) * step; x <= cam.x0 + cam.w; x += step) { const sx = cam.sx(x); if (sx > cam.px + 30 && sx < cam.px + cam.pw - 16) p.label(sx, bottomLabels ? cam.py + cam.ph - 11 : cam.py + 3, String(x), '#1c3866', 1, PLATE, 0.75); }
    for (let y = Math.ceil(cam.y0 / step) * step; y <= cam.y0 + cam.h; y += step) { const sy = cam.sy(y); if (sy > cam.py + 14 && sy < cam.py + cam.ph - 16) p.text(cam.px + 3, sy - 3, String(y), '#1c3866', 1, PLATE, 0.75); }
  };
}

/** One part, seen from the side. `a`: the way a gun points, degrees. */
function drawPart(p, id, x, y, r, a, on, k) {
  const R = Math.max(2.5, r * k), dx = Math.cos(a * RAD), dy = -Math.sin(a * RAD);
  const barrel = (long, thick, color) => p.line(x, y, x + dx * long * k, y + dy * long * k, Math.max(1.5, thick * k), color);
  switch (id) {
    case 'wheel': case 'bigwheel': case 'giantwheel': p.disc(x, y, R, '#26262b'); p.disc(x, y, R * 0.55, '#d6d6d6'); p.disc(x, y, R * 0.2, '#26262b'); break;
    case 'track': p.disc(x, y, R, '#26262b'); p.ring(x, y, R * 0.75, Math.max(1, k), '#e0b84a'); p.disc(x, y, R * 0.3, '#e0b84a'); break;
    case 'thruster': { const u = 6 * k, q = 9 * k; if (on > 0.15) { p.shape([x - dx * q * 0.6 - dy * u * 0.8, y - dy * q * 0.6 + dx * u * 0.8, x - dx * q * 0.6 + dy * u * 0.8, y - dy * q * 0.6 - dx * u * 0.8, x - dx * q * (1.2 + 2.2 * on), y - dy * q * (1.2 + 2.2 * on)], '#ff7a18'); } p.shape([x + dx * q, y + dy * q, x - dx * q * 0.7 - dy * u * 1.1, y - dy * q * 0.7 + dx * u * 1.1, x - dx * q * 0.7 + dy * u * 1.1, y - dy * q * 0.7 - dx * u * 1.1], '#7d3fc4'); break; }
    case 'tank': p.disc(x, y, R, '#d42a1e'); p.box(x - R * 0.7, y - 1, R * 1.4, Math.max(2, 2 * k), '#ffffff'); break;
    case 'flak': p.disc(x, y, R, '#3a7f8c'); p.line(x - 3 * k, y, x - 3 * k, y - 13 * k, 2 * k, '#174a54'); p.line(x + 3 * k, y, x + 3 * k, y - 13 * k, 2 * k, '#174a54'); break;
    case 'dome': p.disc(x, y, R, '#4ab7e8'); p.ring(x, y, R, Math.max(1, k), '#0d5c85'); break;
    case 'repair': p.disc(x, y, R, '#ffffff'); p.ring(x, y, R, Math.max(1, k), '#0a7a2f'); p.box(x - R * 0.6, y - k, R * 1.2, 2 * k, '#0a7a2f'); p.box(x - k, y - R * 0.6, 2 * k, R * 1.2, '#0a7a2f'); break;
    default: { const long = { scatter: 13, mortar: 13, railgun: 30, howitzer: 24 }[id] ?? 20, thick = { scatter: 7, mortar: 8, railgun: 3, howitzer: 8, cluster: 7, emp: 5 }[id] ?? 5; barrel(long, thick, '#101014'); p.disc(x, y, R, id === 'emp' ? '#4a6cf0' : '#5b1d1d'); p.disc(x, y, R * 0.45, '#f0c060'); }
  }
}

/** Everything of a moment but the ground. `def`: of the mission; `all`: also words. */
function drawScene(p, S, cam, snap, def, names, { words = 2, trail = null, tracks = null } = {}) {
  const { sim, phys } = S, { sx, sy, k } = cam, DEAD = phys.F_DEAD, OFF = phys.F_DEBRIS;
  const inside = (x, y, m = 60) => sx(x) > cam.px - m && sx(x) < cam.px + cam.pw + m && sy(y) > cam.py - m && sy(y) < cam.py + cam.ph + m;
  const put = (x, y, text, c, size = words) => size > 0 && p.label(sx(x), sy(y), text, c, size, PLATE, 0.82);
  if (snap.ruin) {
    const q = snap.ruin, hue = q.kind === 'flood' ? '#2a7fd0' : '#b05a20', l = sx(q.left), r = sx(q.right), f = sy(q.floor);
    if (l > cam.px) p.box(cam.px, cam.py, l - cam.px, cam.ph, hue, 0.3);
    if (r < cam.px + cam.pw) p.box(r, cam.py, cam.px + cam.pw - r, cam.ph, hue, 0.3);
    if (f < cam.py + cam.ph) p.box(cam.px, f, cam.pw, cam.py + cam.ph - f, hue, 0.35);
    for (const x of [l, r]) if (x > cam.px && x < cam.px + cam.pw) p.box(x - 1, cam.py, 3, cam.ph, hue);
    if (f < cam.py + cam.ph) p.box(cam.px, f - 1, cam.pw, 3, hue);
  }
  const zone = def.goal.zone;
  if (zone) {
    p.box(sx(zone.x), sy(zone.y), zone.w * k, zone.h * k, '#19b34a', 0.16);
    p.frame(sx(zone.x), sy(zone.y), zone.w * k, zone.h * k, '#0c8a35', 2);
    const fx = sx(zone.x + zone.w / 2), fy = sy(zone.y);
    p.box(fx - 1, fy - 30, 3, 34, INK); p.shape([fx + 2, fy - 30, fx + 24, fy - 22, fx + 2, fy - 14], '#0c8a35');
  }
  if (trail) { let px = null, py = null; for (let i = 0; i < trail.length; i += 3) { if (trail[i] > snap.tick) break; const x = sx(trail[i + 1]), y = sy(trail[i + 2]); if (px !== null) p.line(px, py, x, y, 1.5, YOU, 0.45); px = x; py = y; } }
  if (tracks) for (const t of tracks) if (t.from <= snap.tick && t.to > snap.tick - 150) for (let i = 0; i + 3 < t.path.length && t.from + i <= snap.tick; i += 4) if (inside(t.path[i], t.path[i + 1], 0)) p.disc(sx(t.path[i]), sy(t.path[i + 1]), 1.3, t.own ? YOU : FOE, 0.75);

  const tail = [], colours = coloursOf(def), glass = new Set(def.cogs.flatMap((c) => (c.t === 'spare' ? c.ids : [])));
  def.things.forEach((t, i) => {
    const q = snap.things[i];
    if (!q || q.gone || !inside(q.x, q.y)) return;
    const x = sx(q.x), y = sy(q.y), r = Math.max(5, q.r * k);
    if (t.t === 'cog') { for (let a = 0; a < 360; a += 45) p.line(x, y, x + Math.cos(a * RAD) * r, y + Math.sin(a * RAD) * r, Math.max(2.5, r * 0.35), colours[i] === 'copper' ? '#6e2410' : '#8a6100'); p.disc(x, y, r * 0.74, colours[i] === 'copper' ? '#d9622b' : '#ffc62b'); p.disc(x, y, r * 0.3, SKY); }
    if (t.t === 'lamp' && glass.has(t.id)) { p.disc(x, y, r * 1.1, '#eaf7ff', 0.9); p.ring(x, y, r * 1.1, 2.2, '#3a5f86'); p.disc(x, y, r * 0.5, '#ff6f8a'); } else if (t.t === 'lamp') {
      if (t.path) p.dashes(sx(t.x), sy(t.y), sx(t.path.x), sy(t.path.y), 1.5, '#b08a00', 0.8);
      p.disc(x, y, r * 1.5, '#ffe45a', 0.4); p.disc(x, y, r, '#ffdf20'); p.ring(x, y, r, 1.6, '#7a5b00'); p.box(x - 1, y - r - 5, 3, 5, INK);
    }
    if (t.t === 'mine') { for (let a = 0; a < 360; a += 45) p.line(x, y, x + Math.cos(a * RAD) * r * 1.5, y + Math.sin(a * RAD) * r * 1.5, 2, INK); p.disc(x, y, r, '#1b1b1f'); p.disc(x, y, Math.max(2, r * 0.4), '#ff2a2a'); }
    if (t.t === 'can') { p.box(x - r * 0.7, y - r * 0.8, r * 1.4, r * 1.7, '#e0442a'); p.frame(x - r * 0.7, y - r * 0.8, r * 1.4, r * 1.7, INK, 1); p.box(x - r * 0.4, y - r * 0.2, r * 0.8, 3, '#ffffff'); }
    tail.push(() => put(q.x, q.y + (r + 5) / k, `${names.things[i]}${colours[i] ? ` ${colours[i]}` : ''}${glass.has(t.id) ? ' (glass)' : ''}`, INK));
  });

  const seats = new Map(snap.rigs.map((q) => [q.r, q]));
  const hidden = (r) => r >= 0 && seats.get(r)?.seen === false;
  for (let b = 0; b < snap.nb; b++) {
    const i = snap.bA[b], j = snap.bB[b];
    if (snap.bBroken[b] || (snap.jFlags[i] & DEAD) || (snap.jFlags[j] & DEAD) || hidden(snap.jRig[i]) || !inside(snap.jx[i], snap.jy[i])) continue;
    const id = sim.MATERIALS[snap.bMat[b]].id, off = (snap.jFlags[i] & OFF) !== 0, thick = Math.max(id === 'cable' ? 1 : 1.6, THICK[id] * k);
    const at = [sx(snap.jx[i]), sy(snap.jy[i]), sx(snap.jx[j]), sy(snap.jy[j])];
    if (k > 0.7 && !off) p.line(...at, thick + 1.4, INK, 0.55);
    p.line(...at, thick, MATS[id], off ? 0.4 : 1);
  }
  for (let j = 0; j < snap.nj; j++) {
    if ((snap.jFlags[j] & DEAD) || hidden(snap.jRig[j]) || !inside(snap.jx[j], snap.jy[j])) continue;
    const x = sx(snap.jx[j]), y = sy(snap.jy[j]), off = (snap.jFlags[j] & OFF) !== 0, q = seats.get(snap.jRig[j]);
    if (snap.jFlags[j] & phys.F_RUBBLE) { p.disc(x, y, Math.max(1, 3 * k), '#6b4a28'); continue; }
    if (snap.jPart[j] >= 0) {
      const row = sim.PARTS[snap.jPart[j]], gun = row.shell !== undefined;
      let a = snap.jFace[j] + (q?.tilt ?? 0);
      if (gun && q?.seat === 0 && snap.aim !== null) a = sim.inArc(Math.round(snap.aim), sim.swungOver(snap.jFace[j], q.tilt, Math.round(snap.aim)), row.arc);
      if (!off) drawPart(p, row.id, x, y, row.r, a, snap.jOn[j] ?? 0, k); else p.disc(x, y, Math.max(2, row.r * k * 0.8), '#777777', 0.6);
    } else if (k >= 1 && !off) p.disc(x, y, 1.6 * Math.sqrt(k), INK);
  }
  for (const q of snap.rigs) {
    if (!q.seen || !q.alive) continue;
    const x = snap.jx[q.core], y = snap.jy[q.core], hue = q.seat === 0 ? YOU : def.foes[q.seat - 1].friend ? FRIEND : FOE;
    if (!inside(x, y)) continue;
    p.disc(sx(x), sy(y), Math.max(4, 12 * k), hue); p.disc(sx(x), sy(y), Math.max(2, 7 * k), q.seat === 0 ? '#8dff9f' : def.foes[q.seat - 1].friend ? '#a8c8ff' : '#ffb0a0');
    const top = q.y0 < y ? q.y0 : y - 50;
    tail.push(() => put(x, top - (words * 7 + 14) / k, q.seat === 0 ? 'you' : `${names.rigs[q.seat]}${q.hp < 0.97 ? ` ${Math.round(q.hp * 100)}%` : ''}`, hue));
  }
  for (const s of snap.shells) if (inside(s.x, s.y)) { const v = Math.hypot(s.vx, s.vy) || 1; p.line(sx(s.x), sy(s.y), sx(s.x) - (s.vx / v) * 11, sy(s.y) - (s.vy / v) * 11, 3, s.own ? YOU : FOE); p.disc(sx(s.x), sy(s.y), 3.2, INK); }
  for (const f of tail) f();
}

const LEGEND = [['dirt', GROUND[1]], ['rock', GROUND[2]], ['girder', GROUND[3]], ['anchor', GROUND[4]]];

/** The world, or a stretch of it, not wider than `wide` pixels. */
export function worldPicture(S, snap, def, { x0 = 0, x1 = def.map.w, wide = 1400, tall = 900 } = {}) {
  const k = Math.min(wide / (x1 - x0), tall / def.map.h, 1.2), w = Math.round((x1 - x0) * k), h = Math.round(def.map.h * k), names = namesOf(def);
  const p = new Paint(w, h + 26, SKY), cam = camera(x0, 0, k, 0, 0, w, h);
  p.clip = [0, 0, w, h];
  drawGround(p, cam, snap.ground);
  const labels = drawGrid(p, cam);
  drawScene(p, S, cam, snap, def, names);
  labels();
  p.clip = [0, 0, w, h + 26];
  p.box(0, h, w, 26, '#ffffff');
  let x = 8;
  for (const [name, c] of LEGEND) { p.box(x, h + 7, 14, 12, c); p.frame(x, h + 7, 14, 12, INK); p.text(x + 19, h + 10, name, INK, 1); x += 34 + name.length * 6; }
  p.text(x + 10, h + 10, `x to the right, y DOWN, in units; a rig's grid step is 10 units${def.wind ? `; wind ${def.wind} to the ${def.wind > 0 ? 'right' : 'left'}` : ''}`, INK, 1);
  return p.png();
}

/** The rig large, on the grid it is built on. `load`: of each of rig.beams. */
export function rigPicture(S, snap, rig, def, load, title) {
  const { sim } = S, me = snap.rigs.find((q) => q.seat === 0), cx = snap.jx[me.core], cy = snap.jy[me.core];
  const xs = [-5, 5], ys = [-5, 5];
  for (const k of [...rig.beams.flatMap((b) => [b.a, b.b]), ...rig.parts.map((q) => q.at)]) { xs.push(sim.jointX(k) - 3, sim.jointX(k) + 3); ys.push(sim.jointY(k) - 3, sim.jointY(k) + 3); }
  const [gx0, gx1, gy0, gy1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min(4, 1100 / ((gx1 - gx0) * 10), 800 / ((gy1 - gy0) * 10)), pw = Math.max(560, Math.round((gx1 - gx0) * 10 * k)), ph = Math.round((gy1 - gy0) * 10 * k), left = 34, head = 30, foot = 40;
  const p = new Paint(left + pw + 6, head + ph + foot, '#ffffff'), cam = camera(cx - pw / k / 2 + (gx0 + gx1) * 5, cy + gy0 * 10, k, left, head, pw, ph);
  p.box(left, head, pw, ph, SKY);
  p.clip = [left, head, left + pw, head + ph];
  drawGround(p, cam, snap.ground);
  const g = (n) => n * 10 * k >= 14;
  const every = [1, 2, 5, 10].find((n) => n * 10 * k >= 22) ?? 10;
  const X = (n) => cam.sx(cx + n * 10), Y = (n) => cam.sy(cy + n * 10);
  const lo = Math.ceil((cam.x0 - cx) / 10), hi = Math.floor((cam.x0 + cam.w - cx) / 10);
  for (let n = lo; n <= hi; n++) if (g(1) || n % every === 0) p.box(X(n), head, 1, ph, '#2a4a7a', n === 0 ? 0.6 : n % 2 === 0 ? 0.25 : 0.12);
  for (let n = gy0; n <= gy1; n++) if (g(1) || n % every === 0) p.box(left, Y(n), pw, 1, '#2a4a7a', n === 0 ? 0.6 : n % 2 === 0 ? 0.25 : 0.12);
  // (Only the rig: things and foes near it would hide the grid.)
  drawScene(p, S, cam, { ...snap, rigs: [me], jRig: snap.jRig, shells: [], things: [] }, { ...def, goal: { t: 'none' }, things: [] }, namesOf(def), { words: 0 });
  rig.beams.forEach((b, i) => {
    const l = Math.abs(load?.[i] ?? 0);
    if (l < 0.7) return;
    const x = (X(sim.jointX(b.a)) + X(sim.jointX(b.b))) / 2, y = (Y(sim.jointY(b.a)) + Y(sim.jointY(b.b))) / 2;
    p.line(X(sim.jointX(b.a)), Y(sim.jointY(b.a)), X(sim.jointX(b.b)), Y(sim.jointY(b.b)), 2, l >= 1 ? '#ff0000' : '#ff9a00');
    p.label(x, y - 5, `${Math.round(l * 100)}%`, l >= 1 ? '#d00000' : '#a05a00', 1, PLATE);
  });
  // (Guns look alike: each with its name. Wheels, tanks and thrusters do not.)
  for (const q of rig.parts) if (!sim.isWheel(q.kind) && q.kind !== 'tank' && q.kind !== 'thruster') p.label(X(sim.jointX(q.at)), Y(sim.jointY(q.at)) + 9 * k, q.kind, INK, 1, PLATE, 0.8);
  p.clip = [0, 0, p.w, p.h];
  for (let n = lo; n <= hi; n++) if (n % every === 0) p.label(X(n), head + ph + 5, String(n), INK, 1);
  for (let n = gy0; n <= gy1; n++) if (n % every === 0) p.text(8, Y(n) - 3, String(n), INK, 1);
  p.text(8, 6, title, INK, 2);
  let x = 8;
  for (const [name, c] of Object.entries(MATS)) { p.box(x, head + ph + 24, 16, 6, c); p.text(x + 20, head + ph + 23, name, INK, 1); x += 32 + name.length * 6; }
  return p.png();
}

// --- the film strip ----------------------------------------------------------------------------------

const MOST = 12, LEAST = 8, APART = 30;

/** The moments that matter most, spread over the try. */
function choose(film) {
  const { snaps, moments } = film, end = snaps.at(-1).tick;
  const list = [{ tick: 0, worth: 100, text: 'start' }, { tick: end, worth: 96, text: 'the end' }, ...moments.map((m) => ({ ...m }))].sort((a, b) => b.worth - a.worth || a.tick - b.tick);
  const out = [];
  // (Of things that happen all the time, a shot say, the first ones, and those that did something.)
  const seen = {};
  for (const m of list) {
    const kind = m.text.replace(/[0-9]+/g, '');
    seen[kind] = (seen[kind] ?? 0) + 1;
    if (out.length >= MOST - 1) break;
    // (What decides it is in the same picture as the end.)
    const decided = m.at && out.find((q) => q.worth >= 96 && q.text !== 'start' && !q.at && Math.abs(q.tick - m.tick) < 100);
    if (decided && m.worth >= 60) { decided.at = m.at; decided.text += `: ${m.text}`; continue; }
    if (m.text === 'the end' && out.some((q) => q.worth === 99 && m.tick - q.tick < 150)) continue;
    if (m.worth < 96 && (seen[kind] > (m.worth >= 80 ? 6 : 2) || (m.worth < 40 && out.length >= LEAST) || out.some((q) => Math.abs(q.tick - m.tick) < APART))) continue;
    if (!out.some((q) => q.tick === m.tick)) out.push(m);
  }
  // The longest gaps are filled, so that one can follow what goes on.
  while (out.length < MOST) {
    out.sort((a, b) => a.tick - b.tick);
    let best = -1, wide = out.length < LEAST ? 60 : 420;
    for (let i = 1; i < out.length; i++) if (out[i].tick - out[i - 1].tick > wide) { wide = out[i].tick - out[i - 1].tick; best = i; }
    if (best < 0) break;
    out.splice(best, 0, { tick: Math.round((out[best].tick + out[best - 1].tick) / 2), worth: 0, text: '' });
  }
  return out.sort((a, b) => a.tick - b.tick).map((m) => ({ ...m, snap: snaps.reduce((a, b) => (Math.abs(b.tick - m.tick) < Math.abs(a.tick - m.tick) ? b : a)) }));
}

export function filmPicture(S, film, def, title) {
  const frames = choose(film), cols = 3, fw = 464, fh = 290, cap = 20, rows = Math.ceil(frames.length / cols), names = namesOf(def);
  const p = new Paint(cols * (fw + 4), 26 + rows * (fh + cap + 4), '#ffffff');
  p.text(8, 7, title, INK, 2);
  frames.forEach((f, i) => {
    const px = (i % cols) * (fw + 4), py = 26 + Math.floor(i / cols) * (fh + cap + 4), { snap } = f, me = snap.rigs.find((q) => q.seat === 0);
    const x = snap.jx[me.core], y = snap.jy[me.core];
    // The own rig, and where it happens, or the nearest foe if it is not too far.
    let other = f.at ?? null;
    if (!other) { const near = snap.rigs.filter((q) => q.seat > 0 && q.seen && q.alive).map((q) => ({ x: snap.jx[q.core], y: snap.jy[q.core] })).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]; if (near && Math.abs(near.x - x) < 1100 && Math.abs(near.y - y) < 700) other = near; }
    if (other && Math.hypot(other.x - x, other.y - y) > 2200) other = null;
    const wide = Math.max(620, other ? Math.max(Math.abs(other.x - x) + 260, (Math.abs(other.y - y) + 240) * (fw / fh)) : 0), k = fw / wide;
    let x0 = (other ? (x + other.x) / 2 : x) - wide / 2, y0 = (other ? (y + other.y) / 2 : y) - (fh / k) * 0.55;
    if (wide < def.map.w) x0 = Math.max(-40, Math.min(def.map.w + 40 - wide, x0));
    y0 = Math.min(def.map.h + 30 - fh / k, y0);
    p.clip = [px, py, px + fw, py + fh];
    p.box(px, py, fw, fh, SKY);
    const cam = camera(x0, y0, k, px, py, fw, fh);
    drawGround(p, cam, snap.ground);
    const labels = drawGrid(p, cam);
    drawScene(p, S, cam, snap, def, names, { words: 1, trail: film.trail, tracks: film.tracks });
    labels();
    if (f.at) p.ring(cam.sx(f.at.x), cam.sy(f.at.y), 16, 2, '#ff2ad0');
    p.frame(px, py, fw, fh, INK);
    p.clip = [px, py, px + fw, py + fh + cap];
    p.box(px, py + fh, fw, cap, '#20242e');
    p.text(px + 6, py + fh + 4, `${(snap.tick / 60).toFixed(1)}s ${f.text}`.slice(0, 38), '#ffffff', 2);
    p.clip = [0, 0, p.w, p.h];
  });
  return p.png();
}
