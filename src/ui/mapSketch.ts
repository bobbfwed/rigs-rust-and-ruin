// A small picture for each map in the lobby, drawn from the map itself: the outline of its ground, and what
// is lost of it by the end. Made once per map and kept.

import { AIR, ROCK } from '../sim/constants';
import { MAPS } from '../sim/maps';
import type { MapDef, MapPiece } from '../sim/terrain';

const WIDE = 480;
const kept = new Map<string, string>();

/** The line around a piece: its closed outline, or its top there and its bottom back. */
export function outlineOf(p: MapPiece): number[] {
  if (p.outline) return p.top.length >= 4 && p.top[0] === p.top[p.top.length - 2] ? [] : p.outline;
  const back: number[] = [];
  for (let i = p.bottom.length - 2; i >= 0; i -= 2) back.push(p.bottom[i]!, p.bottom[i + 1]!);
  return [...p.top, ...back];
}

function paint(map: MapDef): string {
  const s = WIDE / map.w, high = Math.round(map.h * s);
  const c = document.createElement('canvas');
  c.width = WIDE;
  c.height = high;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return '';
  const trace = (line: readonly number[]): void => { for (let i = 0; i < line.length; i += 2) if (i === 0) g.moveTo(line[i]! * s, line[i + 1]! * s); else g.lineTo(line[i]! * s, line[i + 1]! * s); g.closePath(); };
  for (const p of map.pieces) {
    const line = outlineOf(p);
    if (line.length < 6) continue;
    g.globalCompositeOperation = p.mat === AIR ? 'destination-out' : 'source-over';
    g.fillStyle = p.mat === ROCK ? '#4c6594' : '#5a76a6';
    g.beginPath();
    trace(line);
    for (const hole of p.holes ?? []) trace(hole);
    g.fill('evenodd');
  }
  // The upper edge of the ground catches the light.
  const img = g.getImageData(0, 0, WIDE, high), d = img.data;
  for (let x = 0; x < WIDE; x++) {
    for (let y = high - 1; y > 0; y--) {
      const i = (y * WIDE + x) * 4;
      if (d[i + 3]! > 127 && d[i - WIDE * 4 + 3]! <= 127) { d[i] = 169; d[i + 1] = 220; d[i + 2] = 238; d[i + 3] = 255; }
    }
  }
  g.putImageData(img, 0, 0);
  // What is lost round after round, stronger the sooner: mostly on the sky behind, a little on the ground.
  const water = map.ruin === 'flood';
  for (const [mode, alpha] of [['destination-over', 0.12], ['source-atop', 0.05]] as const) {
    g.globalCompositeOperation = mode;
    g.fillStyle = water ? `rgba(70,170,205,${alpha})` : `rgba(214,84,52,${alpha})`;
    for (const r of map.ruinPlan ?? []) {
      if (water) { if (r.floor < map.h) g.fillRect(0, r.floor * s, WIDE, high); continue; }
      if (r.left > 0) g.fillRect(0, 0, r.left * s, high);
      if (r.right < map.w) g.fillRect(r.right * s, 0, WIDE - r.right * s, high);
    }
  }
  return c.toDataURL();
}

export function mapSketch(id: string): HTMLElement | null {
  const map = MAPS.find(m => m.id === id);
  return map ? sketchOfMap(map) : null;
}

/** The same for any map: that of a mission, say. */
export function sketchOfMap(map: MapDef): HTMLElement | null {
  let url = kept.get(map.id);
  if (url === undefined) { url = paint(map); kept.set(map.id, url); }
  if (!url) return null;
  const img = document.createElement('img');
  img.className = 'map-sketch';
  img.alt = '';
  img.draggable = false;
  img.width = WIDE;
  img.height = Math.round((map.h * WIDE) / map.w);
  img.src = url;
  return img;
}
