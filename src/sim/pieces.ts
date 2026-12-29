// The pieces that maps are put together from: slabs, shapes, islands, girders, stones. For the maps of the game (maps.ts) and
// those of the missions (missions/). What to know when drawing a map stands at the top of maps.ts.

import { ANCHOR, GIRDER, ROCK } from './constants';
import type { MapPiece } from './terrain';

/** The ground between a top line and a bottom line, each as x, y, x, y ... with rising x. */
export function piece(mat: number, top: number[], bottom: number[], rough = 0, skin = 0): MapPiece {
  return { mat, top, bottom, rough, skin };
}

/** A level slab from x0 to x1 with its top at y. */
export function slab(mat: number, x0: number, x1: number, y: number, thick: number, rough = 0): MapPiece {
  return piece(mat, [x0, y, x1, y], [x0, y + thick, x1, y + thick], rough);
}

/** A floating island: flat on top, belly below, thin at both ends. */
export function island(mat: number, x0: number, x1: number, y: number, thick: number, rough: number): MapPiece[] {
  const mid = (x0 + x1) / 2;
  return [
    piece(mat, [x0, y + 8, x0 + 30, y, x1 - 30, y, x1, y + 8], [x0, y + 16, x0 + 90, y + thick * 0.8, mid, y + thick, x1 - 90, y + thick * 0.8, x1, y + 16], rough),
    slab(ANCHOR, mid - 40, mid + 40, y + thick * 0.35, 16),
  ];
}

/** A closed shape with rounded corners. `rough` is how far weather moved its edge. */
export function shape(mat: number, outline: number[], rough = 0, skin = 0, round = 50, holes?: number[][]): MapPiece {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (let i = 0; i < outline.length; i += 2) {
    x0 = Math.min(x0, outline[i]!);
    x1 = Math.max(x1, outline[i]!);
  }
  // Room for the roughness; the painting stops at the map's edge anyway.
  const box = [x0 - 40, 0, x1 + 40, 0];
  return { mat, top: box, bottom: box, rough, skin, outline, round, ...(holes ? { holes } : {}) };
}

/**
 * A floating island: `top` is its upper edge as x, y pairs from left to right, the belly hangs `thick`
 * below it, deepest at the share `lean` of its width, and thins out toward both tips, so that a rig
 * coming up a ramp below still gets past them. It has an anchor inside.
 */
export function isle(mat: number, top: number[], thick: number, lean: number, rough: number): MapPiece[] {
  const x0 = top[0]!;
  const x1 = top[top.length - 2]!;
  const at = (x: number): number => {
    for (let i = 2; i < top.length; i += 2) {
      if (x <= top[i]!) return top[i - 1]! + ((top[i + 1]! - top[i - 1]!) * (x - top[i - 2]!)) / (top[i]! - top[i - 2]!);
    }
    return top[top.length - 1]!;
  };
  const under = (f: number, depth: number): [number, number] => {
    const x = x0 + (x1 - x0) * f;
    return [x, at(x) + thick * depth];
  };
  const mid = x0 + (x1 - x0) * lean;
  return [
    shape(mat, [
      ...top, x1 + 12, at(x1) + 16,
      ...under(1 - (1 - lean) * 0.3, 0.5), ...under(lean + (1 - lean) * 0.35, 0.88), mid, at(mid) + thick, ...under(lean * 0.62, 0.82), ...under(lean * 0.25, 0.48),
      x0 - 12, at(x0) + 16,
    ], rough, 0, 26),
    slab(ANCHOR, mid - 34, mid + 34, at(mid) + thick * 0.45, 12),
  ];
}

/**
 * A storey inside a cavern: `top` from left to right, `under` from right to left, and an anchor at (ax, ay).
 * It is painted after the cavern was cut out.
 */
export function stratum(mat: number, top: number[], under: number[], ax: number, ay: number): MapPiece[] {
  return [shape(mat, [...top, ...under], 8, 0, 26), slab(ANCHOR, ax - 40, ax + 40, ay, 12)];
}

/** Points x, y, x, y ... moved by (dx, dy). */
export function off(dx: number, dy: number, pts: number[]): number[] {
  return pts.map((v, i) => v + (i % 2 === 0 ? dx : dy));
}

/** Pieces moved by (dx, dy): a scene that was drawn on its own. */
export function moved(dx: number, dy: number, pieces: MapPiece[]): MapPiece[] {
  return pieces.map((p) => ({
    ...p,
    top: off(dx, dy, p.top),
    bottom: off(dx, dy, p.bottom),
    ...(p.outline ? { outline: off(dx, dy, p.outline) } : {}),
    ...(p.holes ? { holes: p.holes.map((h) => off(dx, dy, h)) } : {}),
  }));
}

/** A riveted girder from one point to another along its top edge, hanging through by `sag` in the middle. */
export function girder(x0: number, y0: number, x1: number, y1: number, sag = 0, thick = 14): MapPiece {
  const n = sag === 0 ? 1 : 10;
  const top: number[] = [];
  const bottom: number[] = [];
  // Cells are filled column by column, so a slanting girder is as many units taller as it slants.
  const tall = (thick * Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0))) / (x1 - x0);
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const x = x0 + (x1 - x0) * f;
    const y = y0 + (y1 - y0) * f + sag * 4 * f * (1 - f);
    top.push(x, y);
    bottom.push(x, y + tall);
  }
  return piece(GIRDER, top, bottom);
}

/** A boulder half sunk into the ground at (x, y). Different seeds of roughness make each one different. */
export function boulder(x: number, y: number, r: number): MapPiece {
  return shape(ROCK, [x - r * 1.5, y + r * 0.6, x - r, y - r * 0.35, x - r * 0.2, y - r * 0.8, x + r * 0.7, y - r * 0.55, x + r * 1.5, y + r * 0.6], r * 0.25, 0, r * 0.6);
}

/** A thin wall of rock that hangs from a ceiling at `y0` down to `y1`: it hides you, but stops no railgun. */
export function curtain(x: number, y0: number, y1: number): MapPiece {
  return shape(ROCK, [x - 46, y0, x + 40, y0, x + 24, y0 + (y1 - y0) * 0.5, x + 16, y1, x - 12, y1 - 6, x - 20, y0 + (y1 - y0) * 0.45], 5, 0, 16);
}

/** A small stone in the air that nothing brings down for good. */
export function crumb(x: number, y: number, r: number): MapPiece[] {
  return [
    shape(ROCK, [x - r, y - r * 0.4, x - r * 0.3, y - r * 0.6, x + r * 0.8, y - r * 0.5, x + r * 1.1, y, x + r * 0.3, y + r * 0.9, x - r * 0.5, y + r * 0.6], r * 0.2, 0, r * 0.4),
    slab(ANCHOR, x - 12, x + 12, y - 6, 12),
  ];
}
