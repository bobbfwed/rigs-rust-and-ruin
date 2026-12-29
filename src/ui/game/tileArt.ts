// Small pictures of materials and parts for the palette and the timeline, drawn with the game's own art.

import { materialIndex, partIndex } from '../../sim/constants';
import type { MaterialId, PartId } from '../../sim/types';
import { Chains, drawBelt } from '../../render/belts';
import { P_LIGHT, P_MOUNT, RigSheet, rowOf } from '../../render/rigArt';
import { GLASS_HIGH, GLASS_LOW, GLASS_W, GLASS_X } from '../../render/tankArt';
import { TRACK_R, WHEEL_KIND, WHEEL_SIZE, W_TRACK } from '../../render/wheelArt';

let sheet: RigSheet | null = null;
const LIFT = 'rgba(150, 190, 235, 0.24)';
const made = new Map<string, string>();
/** What of a part's box to show: middle and width in units. */
const VIEW: Partial<Record<PartId, [number, number, number]>> = {
  thruster: [-1.6, 0, 32], dome: [4, 0, 26], repair: [6, 0, 28], railgun: [16, 0, 52], howitzer: [14, 0, 46],
};

/** A data URL, made once per kind and size. */
export function tilePicture(kind: MaterialId | PartId, w: number, h: number): string {
  const key = `${kind}:${w}x${h}`;
  const old = made.get(key);
  if (old) return old;
  sheet ??= new RigSheet(2, true);
  const c = document.createElement('canvas');
  const q = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
  c.width = w * q; c.height = h * q;
  // (In ordinary memory, like the sheet: it is read out again at once.)
  const g = c.getContext('2d', { willReadFrequently: true })!;
  if (isMaterial(kind)) {
    // The beam seen lengthwise, thick enough to tell the materials apart.
    const s = Math.min(3, h / 7) * q;
    g.setTransform(s, 0, 0, s, 2 * q, (h * q) / 2);
    sheet.beam(g, rowOf(materialIndex(kind), true), 0, (w * q - 4 * q) / s, 1);
  } else if (kind === 'tank') {
    // Stands upright, and full.
    const s = (Math.min(w, h) * q) / 21;
    g.setTransform(s, 0, 0, s, (w * q) / 2, (h * q) / 2 + s);
    sheet.put(g, partIndex(kind));
    g.fillStyle = '#ffd27a';
    g.fillRect(GLASS_X, GLASS_HIGH, GLASS_W, GLASS_LOW - GLASS_HIGH);
  } else if (WHEEL_KIND[partIndex(kind)]! >= 0) wheel(g, sheet, WHEEL_KIND[partIndex(kind)]!, w * q, h * q);
  else {
    const [mx, my, span] = VIEW[kind] ?? [11, 0, 42];
    const s = Math.min((w * q) / (span * 0.86), (h * q) / (span * 0.56));
    const a = (kind === 'dome' || kind === 'thruster' ? -90 : -28) * (Math.PI / 180);
    const cs = Math.cos(a) * s, sn = Math.sin(a) * s;
    g.setTransform(cs, sn, -sn, cs, (w * q) / 2 - mx * cs + my * sn, (h * q) / 2 - mx * sn - my * cs);
    sheet.put(g, partIndex(kind));
    g.setTransform(s, 0, 0, s, (w * q) / 2 - mx * cs, (h * q) / 2 - mx * sn);
    sheet.put(g, P_MOUNT);
  }
  if (!isMaterial(kind)) {
    // On the rig its lamps light a part up; here it needs some light of its own.
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = LIFT;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillRect(0, 0, c.width, c.height);
  }
  const url = c.toDataURL();
  made.set(key, url);
  return url;
}

/** The larger a wheel, the more of the tile it fills; a track shows two rollers with their belt. */
const FILL: readonly number[] = [0.7, 0.86, 1];
function wheel(g: CanvasRenderingContext2D, art: RigSheet, kind: number, w: number, h: number): void {
  if (kind === W_TRACK) {
    const s = Math.min((h * 0.86) / (2 * TRACK_R), (w * 0.96) / (2 * TRACK_R + 26));
    const c = new Chains();
    c.find([0, 1], 2, [0], [1], [0], 1);
    drawBelt(g, s, -w / 2 / s, -h / 2 / s, art.wheels(0), [-13, 13], [0, 0], c, 0, { k: 2, run: 0.6, step: 0, swing: 0, big: 1 });
    return;
  }
  const s = (Math.min(w, h) / 2 / (WHEEL_SIZE[kind]! + 1)) * FILL[kind]!;
  g.setTransform(s, 0, 0, s, w / 2, h / 2);
  art.wheels(0).put(g, kind);
  art.put(g, P_LIGHT + kind);
}

export function isMaterial(kind: string): kind is MaterialId {
  return kind === 'timber' || kind === 'steel' || kind === 'stone' || kind === 'cable' || kind === 'plate' || kind === 'reactive';
}
