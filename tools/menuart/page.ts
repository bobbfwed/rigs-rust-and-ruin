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
