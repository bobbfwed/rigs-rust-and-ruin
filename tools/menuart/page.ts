// The page in which tools/menuart.mjs works: finding moments, photographing them, drawing over them.
import { paint } from './art';
import type { Painted, Recipe } from './art';
import { hunt } from './hunt';
import type { Moment } from './hunt';
import { last, plates, shoot } from './shoot';
import type { Shot, View } from './shoot';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const moments = new Map<string, Moment>();
const made = { flat: document.createElement('canvas'), back: document.createElement('canvas'), front: document.createElement('canvas') };
document.getElementById('out')!.append(made.flat);
Object.assign(window, {
  hunt(map: string, seed: number, seats: number, live: boolean, rounds: number) { const got = hunt(map, seed, seats, live, rounds); for (const m of got) moments.set(m.name, m); return got.map((m) => ({ name: m.name, score: +m.score.toFixed(1), why: m.why, tick: m.tick, kind: m.kind, near: Math.round(m.near), air: Math.round(m.air) })); },
  give(name: string) { return JSON.stringify(moments.get(name)); },
  take(text: string) { const m = JSON.parse(text) as Moment; moments.set(m.name, m); return m.name; },
  shoot(name: string, v: View): Shot { return shoot(canvas, moments.get(name)!, v); },
  plate(which: 'full' | 'back') { return plates![which].toDataURL('image/jpeg', 0.9); },
  picture(type = 'image/png', quality = 0.9) { return canvas.toDataURL(type, quality); },
  /** Photographs the moment of a recipe and draws the picture; `made` then gives it. */
  art(rc: Recipe): Painted & { hit: Shot['hit']; ms: number[] } { const t0 = performance.now(), shot = shoot(canvas, moments.get(rc.moment)!, rc.view), t1 = performance.now(); return { ...paint(made.flat, plates!, shot, last!.ground, rc, { back: made.back, front: made.front }), hit: shot.hit, ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)] }; },
  // For working on the drawing: what was photographed is kept as pictures and put back later, which saves playing the battle again each time.
  keep(): { full: string; back: string; solid: string; shot: Shot } {
    const shot = last!.shot, c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = shot.w; c.height = shot.h;
    const d = g.createImageData(shot.w, shot.h);
    for (let y = 0, o = 0; y < shot.h; y++) for (let x = 0; x < shot.w; x++, o += 4) { d.data[o] = d.data[o + 1] = d.data[o + 2] = last!.ground(x, y) * 255; d.data[o + 3] = 255; }
    g.putImageData(d, 0, 0);
    return { full: plates!.full.toDataURL('image/png'), back: plates!.back.toDataURL('image/png'), solid: c.toDataURL('image/png'), shot };
  },
  async redo(kept: { full: string; back: string; solid: string; shot: Shot }, rc: Recipe): Promise<Painted> {
    const open = async (url: string): Promise<HTMLCanvasElement> => { const img = new Image(); img.src = url; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d')!.drawImage(img, 0, 0); return c; };
    const [full, back, solid] = await Promise.all([open(kept.full), open(kept.back), open(kept.solid)]), w = kept.shot.w, h = kept.shot.h, d = solid!.getContext('2d')!.getImageData(0, 0, w, h).data;
    return paint(made.flat, { full: full!, back: back! }, kept.shot, (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(Math.floor(y) * w + Math.floor(x)) * 4]! / 255), rc, { back: made.back, front: made.front });
  },
  /** The picture drawn last, or one of its two sheets, as a data URL; `width` makes it smaller. */
  made(which: 'flat' | 'back' | 'front' = 'flat', type = 'image/webp', quality = 0.8, width = 0) {
    const from = made[which];
    if (!width || width >= from.width) return from.toDataURL(type, quality);
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = width; c.height = Math.round((from.height * width) / from.width);
    g.imageSmoothingQuality = 'high';
    g.drawImage(from, 0, 0, c.width, c.height);
    return c.toDataURL(type, quality);
  },
});
document.title = 'ready';
