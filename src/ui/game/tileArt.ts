// Small pictures of materials and parts for the palette and the timeline, drawn with the game's own art.

import { materialIndex, partIndex } from '../../sim/constants';
import type { MaterialId, PartId } from '../../sim/types';
import { P_MOUNT, P_WHEEL, P_WHEEL_LIGHT, RigSheet, rowOf } from '../../render/rigArt';

let sheet: RigSheet | null = null;
const LIFT = 'rgba(150, 190, 235, 0.24)';
const made = new Map<string, string>();
/** What of a part's box to show: middle and width in units. */
const VIEW: Partial<Record<PartId, [number, number, number]>> = {
  wheel: [0, 0, 20], thruster: [-2, 0, 40], dome: [4, 0, 26], repair: [6, 0, 28], railgun: [16, 0, 52], howitzer: [14, 0, 46],
};

/** A data URL, made once per kind and size. */
export function tilePicture(kind: MaterialId | PartId, w: number, h: number): string {
  const key = `${kind}:${w}x${h}`;
  const old = made.get(key);
  if (old) return old;
  sheet ??= new RigSheet(2);
  const c = document.createElement('canvas');
  const q = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
  c.width = w * q; c.height = h * q;
  const g = c.getContext('2d')!;
  if (isMaterial(kind)) {
    // The beam seen lengthwise, thick enough to tell the materials apart.
    const s = Math.min(3, h / 7) * q;
    g.setTransform(s, 0, 0, s, 2 * q, (h * q) / 2);
    sheet.beam(g, rowOf(materialIndex(kind), true), 0, (w * q - 4 * q) / s, 1);
  } else if (kind === 'wheel') {
    const s = (h * q) / 20;
    g.setTransform(s, 0, 0, s, (w * q) / 2, (h * q) / 2);
    sheet.put(g, P_WHEEL); sheet.put(g, P_WHEEL_LIGHT);
  } else {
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

export function isMaterial(kind: string): kind is MaterialId {
  return kind === 'timber' || kind === 'steel' || kind === 'stone' || kind === 'cable' || kind === 'plate' || kind === 'reactive';
}
