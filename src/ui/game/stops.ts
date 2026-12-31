// The places the rig is sent to in a planned round: flags that are set, pulled and taken away on the picture, the line
// of the way between them, and the pale rig where it arrives. The way itself is worked out in way.ts.

import type { Renderer } from '../../render/index';
import { COMBAT_TICKS, STOPS_MAX, flightOf, groundOf, pullOf } from '../../sim/index';
import { solidAt, surfaceBelow } from '../../sim/terrain';
import { shapeOf } from '../../sim/place';
import type { Shape } from '../../sim/place';
import { meansAir } from '../../route/index';
import type { Leg, Route } from '../../route/index';
import type { Editor, EditorHost } from './editor';
import type { MarkKind } from './film';
import { topOf } from './hit';
import type { StopItem } from './planModel';
import type { Drag, Press } from './pointer';
import { seconds } from './timelineMath';
import { Reach, WAIT_MOST, Way, whyText } from './way';
import type { BarKind } from './way';

/** A flag, in the manner of the other signs (pictures.ts). */
export function flagSign(cls = 'ic'): HTMLElement {
  const el = document.createElement('i');
  el.className = cls;
  el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 21V4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 4h12l-3 4 3 4H7z" fill="currentColor"/></svg>'; // constant markup
  return el;
}

/** Colours of the ways of getting on, here and (as --k) in the timeline. */
export const HOW: Readonly<Record<BarKind, { name: string; ink: string }>> = {
  drive: { name: 'Drive', ink: '#62c6d8' }, hop: { name: 'Hop', ink: '#a5d977' }, fly: { name: 'Fly', ink: '#ffd24d' }, fall: { name: 'Drop', ink: '#d8cfae' }, wait: { name: 'Wait', ink: '#93a3bd' },
};
const BAD = '#ff8a6a', FLAG = '#f4f1e6';
/** Height of the pole (higher over a rig that stands there, so that it can be seen and tapped), size of the cloth, and how near a hand has to come to it, in CSS pixels. */
const POLE = { least: 44, most: 160 }, CLOTH = { w: 26, h: 20 }, NEAR = { mouse: 18, touch: 27 };

const TROUBLE: Readonly<Record<MarkKind, (n: number) => string>> = { breaks: n => (n === 1 ? 'a beam breaks here' : `${n} beams break here`), over: () => 'it falls over here', loose: () => 'the Core comes loose here', lost: () => 'the Core is lost here' };

interface Place { x: number; y: number }

export class Stops {
  readonly way: Way;
  readonly reach: Reach;
  /** The flag under the hand. */
  held: number | null = null;
  /** Where the next flag would stand, under the mouse. */
  private next: Place | null = null;
  private flying: { built: number; yes: boolean } | null = null;

  constructor(private readonly ed: Editor, private readonly cam: Renderer['camera'], private readonly host: EditorHost) {
    this.way = new Way(ed.model);
    this.reach = new Reach(ed.model);
  }

  private get list(): readonly StopItem[] { return this.ed.model.stops; }
  get chosen(): StopItem | null { const s = this.ed.sel; return s?.t === 'stop' ? this.list.find(q => q.id === s.id) ?? null : null; }
  get flies(): boolean {
    const m = this.ed.model;
    if (this.flying?.built !== m.built) this.flying = { built: m.built, yes: flightOf(m.rig, pullOf(this.ed.state)).flies };
    return this.flying.yes;
  }

  // --- the hand ---

  /** The place meant by a point of the world: on the ground there or below it, or in the air for a rig that flies. Null: there is no ground. */
  private placeAt(x: number, y: number): Place | null {
    const t = groundOf(this.ed.state);
    let top = y;
    // (Into the hill: its surface above.)
    for (let i = 0; i < 400 && solidAt(t, x, top); i++) top--;
    if (solidAt(t, x, top)) return null;
    const g = surfaceBelow(t, x, top);
    if (top === y && this.flies && this.inAir(x, y)) return { x: Math.round(x), y: Math.round(y) };
    return g < 0 ? null : { x: Math.round(x), y: Math.round(g) };
  }

  /** How high a flag stands on the screen at a zoom: over the rig that will be there. */
  private pole(s: Place, k: number): number {
    const { rig: r } = this.ed, rig = (r.y - topOf(r) + (this.isAloft(s) ? 0 : this.ed.body().low)) * k;
    return Math.max(POLE.least, Math.min(POLE.most, rig + CLOTH.h + (this.host.touch ? 14 : 6)));
  }

  /** Screen places of a flag: its foot, and the middle of its cloth. */
  private flag(s: Place): { x: number; y: number; top: number; cx: number; cy: number } {
    const x = this.cam.toScreenX(s.x), y = this.cam.toScreenY(s.y), high = y - this.pole(s, this.cam.k);
    // (Lower where the cloth would be under the bar at the top.)
    const top = Math.max(high, Math.min(y - POLE.least, this.host.small() ? 52 : this.host.view().t + 4));
    return { x, y, top, cx: x + CLOTH.w / 2, cy: top + CLOTH.h / 2 };
  }

  /** The middle of a flag's cloth on the screen. */
  spot(s: Place): { x: number; y: number } { const f = this.flag(s); return { x: f.cx, y: f.cy }; }

  /** The flag under a hand, or null. */
  hit(x: number, y: number, touch: boolean): StopItem | null {
    let best: StopItem | null = null, d = NEAR[touch ? 'touch' : 'mouse'];
    for (const s of this.list) {
      const f = this.flag(s), q = Math.hypot(f.cx - x, f.cy - y);
      if (q < d) { d = q; best = s; }
    }
    return best;
  }

  /** One more, behind the others. True if there is one now. */
  add(sx: number, sy: number): boolean {
    const p = this.placeAt(this.cam.toWorldX(sx), this.cam.toWorldY(sy));
    if (!p) { this.host.say('There is no ground to stand on there'); this.host.sound('refused'); return false; }
    if (this.list.length >= STOPS_MAX) { this.host.say(`A route has at most ${STOPS_MAX} stops. Pull one of the flags, or remove one.`); this.host.sound('refused'); return false; }
    this.ed.model.setStops([...this.list, this.ed.model.stop({ ...p, wait: 0 })]);
    this.next = null;
    this.host.sound('order');
    return true;
  }

  remove(id: number): void { this.ed.model.setStops(this.list.filter(s => s.id !== id)); this.host.sound('remove'); }
  clear(): void { this.ed.model.setStops([]); this.host.sound('remove'); }

  setWait(id: number, wait: number, tag: string | null = null): void {
    const s = this.list.find(q => q.id === id), to = Math.max(0, Math.min(WAIT_MOST, Math.round(wait)));
    if (s && s.wait !== to) this.ed.model.setStops(this.list.map(q => (q.id === id ? { ...q, wait: to } : q)), tag);
  }

  drag(s: StopItem, p: Press, tap: () => void): Drag {
    const f = this.flag(s), m = this.ed.model;
    let moved = false;
    m.seal();
    const steps = m.steps;
    const end = (): void => { this.held = null; m.seal(); };
    return {
      move: (x, y): void => {
        if (!moved && Math.hypot(x - p.x0, y - p.y0) < (p.touch ? 9 : 4)) return;
        if (!moved) { moved = true; this.held = s.id; this.ed.clear(); }
        // (The foot goes with the hand, and stands on whatever ground is there: a little above it, so that a slope does not matter.)
        const to = this.placeAt(this.cam.toWorldX(f.x + x - p.x0), this.cam.toWorldY(f.y + y - p.y0) - 4);
        if (!to || !this.list.some(q => q.id === s.id && (q.x !== to.x || q.y !== to.y))) return;
        m.setStops(this.list.map(q => (q.id === s.id ? { ...q, ...to } : q)), 'stop');
        this.ed.refresh();
      },
      up: (): void => { end(); if (moved) { this.host.sound('order'); this.host.changed(); } else tap(); },
      cancel: (): void => { end(); if (m.steps !== steps) this.ed.undo(); },
    };
  }

  /** The mouse over free ground: where a click would send the rig. `null`: a click there does something else. True if the picture changes. */
  point(at: { x: number; y: number } | null): boolean {
    const was = this.next;
    this.next = at && this.list.length < STOPS_MAX ? this.placeAt(this.cam.toWorldX(at.x), this.cam.toWorldY(at.y)) : null;
    return this.next !== null || was !== null;
  }
  get pointing(): boolean { return this.next !== null; }

  // --- in words ---

  /** Why a stop is not reached, and what the rig does instead. */
  private whyOf(id: number): string {
    const m = this.way.missed;
    if (m?.id !== id) return 'Not reached either';
    const s = this.list.find(q => q.id === id), e = this.end;
    return whyText(m.why, this.flies, this.ed.rig.parts.filter(p => p.kind === 'thruster').length, s && e ? e.y + this.ed.body().low - s.y : 0, m.nearer, !!s && s.wait > 0 && this.isAloft(s));
  }
  /** Where the Core is at the end of the way that was found. */
  private get end(): Place | null { const f = this.way.found, p = f?.late ? null : f?.route.path; return p && p.length > 1 ? { x: p[p.length - 2]!, y: p[p.length - 1]! } : null; }

  /** What comes of a stop, for its card. */
  words(id: number): { text: string; bad: boolean } {
    const at = this.way.arrival(id);
    if (!this.way.stale && this.way.found?.late) return { text: this.ed.model.moves.length ? 'Not worked out in time: the rig goes the way it had before' : 'Not worked out in time: the rig stays where it is', bad: true };
    if (this.way.stale || at === undefined) return { text: 'Working out the way…', bad: false };
    if (at === null) return { text: this.whyOf(id), bad: true };
    const wait = this.list.find(s => s.id === id)?.wait ?? 0, real = this.way.waits(id);
    if (real < wait) return { text: `There at ${seconds(at)} s. ${real > 0 ? `It hovers only ${seconds(real)} s` : 'It goes on at once'}: after a longer wait it could not come down safely.`, bad: true };
    return { text: `There at ${seconds(at)} s`, bad: false };
  }

  // --- the picture ---

  /** The ground it can get to, the way, the pale rigs and the flags. `quiet`: something else is being worked on. */
  draw(g: CanvasRenderingContext2D, now: number, quiet: boolean, shade: boolean): void {
    if (shade) this.drawReach(g);
    const stale = this.way.stale, f = this.way.found, model = this.ed.model;
    g.save();
    if (quiet) g.globalAlpha = 0.45;
    if (f && !f.late) this.drawWay(g, f.route, stale); else if (model.moves.length) this.drawOld(g);
    const low = this.ed.body().low;
    this.list.forEach((s, i) => {
      const at = stale && this.held === s.id ? undefined : this.way.arrival(s.id), p = f?.route.path, q = this.flag(s), bad = at === null && !stale;
      // The pale rig: where it stands once it is there; while that is being worked out, over the flag's foot.
      const air = this.isAloft(s), stand = at != null && p && at * 2 + 1 < p.length ? { x: p[at * 2]!, y: p[at * 2 + 1]! } : { x: s.x, y: air ? s.y : s.y - low };
      // (How it leans there is known once its battle has been run.)
      const tilt = at != null && !this.ed.thinking ? this.ed.track.place(null, at)?.tilt ?? 0 : 0;
      if (!bad) this.ed.outline(g, { ...stand, tilt }, `rgba(214,232,244,${stale ? 0.22 : 0.42})`, stale);
      this.drawFlag(g, q, i + 1, bad ? BAD : FLAG, { chosen: this.chosen?.id === s.id, busy: stale ? now : null });
      if (!quiet || (!bad && !this.host.small())) this.label(s, q, at, stale, bad);
    });
    // As far as it gets, if that is not where it was sent.
    const missed = stale ? null : this.way.missed, e = this.end;
    if (missed && e && Math.hypot(e.x - this.ed.rig.x, e.y - this.ed.rig.y) > 40) this.ed.outline(g, { ...e, tilt: 0 }, 'rgba(255,170,130,.5)', true);
    if (!stale) this.drawTrouble(g, quiet);
    if (this.next && !quiet) {
      const q = this.flag(this.next), ok = this.reach.has(this.next.x, this.next.y);
      g.globalAlpha = 0.6;
      this.drawFlag(g, q, this.list.length + 1, ok === false && !this.isAloft(this.next) ? BAD : FLAG, { chosen: false, busy: null });
    }
    g.restore();
  }

  /** Where the plan as rehearsed breaks something, or the rig goes over: said on the way itself, as the choice is the player's. */
  private drawTrouble(g: CanvasRenderingContext2D, quiet: boolean): void {
    const t = this.ed.track, c = this.cam, low = this.ed.body().low, film = t.come.done && !this.ed.thinking ? t.film(0)?.film : null;
    for (const m of film?.marks ?? []) {
      const p = t.place(null, m.at);
      if (!p) continue;
      const x = c.toScreenX(p.x), y = c.toScreenY(p.y + low) - 6;
      g.setLineDash([]); g.lineJoin = 'round';
      g.beginPath(); g.moveTo(x, y - 11); g.lineTo(x + 11, y + 8); g.lineTo(x - 11, y + 8); g.closePath();
      g.fillStyle = BAD; g.fill(); g.strokeStyle = 'rgba(6,12,24,.85)'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#141008'; g.font = '800 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', x, y + 2);
      this.ed.labels.round(x, y, 11);
      if (!quiet) this.ed.labels.put({ x, y, gap: 13, side: 'below', text: TROUBLE[m.kind](m.n), tone: 'warn', rank: 8, far: true });
    }
  }

  private isAloft(s: Place): boolean { return this.inAir(s.x, s.y); }
  /** Whether a rig that flies hangs in the air at a place, or lands on the ground below: the route decides (`meansAir`). */
  private inAir(x: number, y: number): boolean {
    const m = this.ed.model;
    if (this.shape?.built !== m.built) this.shape = { built: m.built, of: shapeOf(m.rig) };
    return meansAir(groundOf(this.ed.state), this.shape.of, x, y);
  }
  private shape: { built: number; of: Shape } | null = null;

  private label(s: StopItem, q: { x: number; y: number; top: number }, at: number | null | undefined, stale: boolean, bad: boolean): void {
    const L = this.ed.labels;
    L.wall({ left: q.x - 4, right: q.x + CLOTH.w + 2, top: q.top - 2, bottom: q.top + CLOTH.h + 4 });
    if (stale || at === undefined) return;
    const first = this.way.missed?.id === s.id;
    // (Of several that are missed only the first one says why: the others follow from it.)
    if (bad) { if (first) L.put({ x: q.x, y: q.y, gap: 8, side: 'below', text: this.whyOf(s.id), tone: 'warn', rank: 9, far: true }); return; }
    const real = this.way.waits(s.id);
    L.put({ x: q.x, y: q.y, gap: 8, side: 'below', text: `${seconds(at!)} s${real > 0 ? `, waits ${seconds(real)} s` : ''}${real < s.wait ? (real > 0 ? ' only' : ', cannot wait') : ''}`, tone: real < s.wait ? 'warn' : 'info', rank: 5 });
  }

  private drawFlag(g: CanvasRenderingContext2D, q: { x: number; y: number; top: number }, n: number, color: string, o: { chosen: boolean; busy: number | null }): void {
    const { x, y, top } = q;
    g.lineCap = 'round'; g.setLineDash([]);
    for (const [ink, w] of [['rgba(6,12,24,.85)', 5], [color, 2.2]] as const) { g.strokeStyle = ink; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x, top); g.stroke(); }
    g.beginPath(); g.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2); g.fillStyle = color; g.fill();
    g.beginPath(); g.moveTo(x, top); g.lineTo(x + CLOTH.w, top + 3); g.lineTo(x + CLOTH.w - 5, top + CLOTH.h / 2); g.lineTo(x + CLOTH.w, top + CLOTH.h - 3); g.lineTo(x, top + CLOTH.h); g.closePath();
    g.fillStyle = color; g.fill();
    g.strokeStyle = o.chosen ? '#ffffff' : 'rgba(6,12,24,.85)'; g.lineWidth = o.chosen ? 2.4 : 1.4; g.stroke();
    g.fillStyle = '#141008'; g.font = '800 14px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), x + CLOTH.w / 2 - 2, top + CLOTH.h / 2 + 0.5);
    // A sign of life while its way is worked out.
    if (o.busy !== null) {
      const a = o.busy / 160;
      g.strokeStyle = '#ffffff'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(x + CLOTH.w / 2 - 2, top + CLOTH.h / 2, 18, a, a + 1.7); g.stroke();
      g.beginPath(); g.arc(x + CLOTH.w / 2 - 2, top + CLOTH.h / 2, 18, a + Math.PI, a + Math.PI + 1.7); g.stroke();
    }
  }

  /** The way along the feet of the rig, a little above them so that it does not lie on the rim of the ground: a line where it drives, an arc of dashes where it hops, and dots where it flies. */
  private drawWay(g: CanvasRenderingContext2D, r: Route, stale: boolean): void {
    const c = this.cam, low = this.ed.body().low, n = r.path.length / 2, thick = Math.max(3.2, Math.min(5, 3 * c.k));
    const stretch = (l: Leg): void => {
      g.beginPath();
      for (let i = l.from; i <= Math.min(l.to, n - 1); i += 2) g.lineTo(c.toScreenX(r.path[i * 2]!), c.toScreenY(r.path[i * 2 + 1]! + (l.how === 'fly' ? 0 : low)) - (l.how === 'fly' ? 0 : 7));
    };
    g.save();
    if (stale) g.globalAlpha *= 0.35;
    g.lineJoin = 'round';
    for (const l of r.legs) {
      g.lineCap = l.how === 'hop' || l.how === 'fall' ? 'butt' : 'round';
      stretch(l); g.setLineDash([]); g.strokeStyle = 'rgba(6,12,24,.6)'; g.lineWidth = thick + 3; g.stroke();
      stretch(l); g.setLineDash(l.how === 'drive' ? [] : l.how === 'fly' ? [0.1, thick * 2.4] : l.how === 'hop' ? [thick * 2.6, thick * 1.8] : [thick, thick]); g.strokeStyle = HOW[l.how].ink; g.lineWidth = l.how === 'fly' ? thick * 1.5 : thick; g.stroke();
    }
    g.setLineDash([]);
    g.restore();
  }

  /** Orders for moving without stops, from an older page: the way of the Core as rehearsed. */
  private drawOld(g: CanvasRenderingContext2D): void {
    const run = this.ed.track.upTo(COMBAT_TICKS), c = this.cam;
    if (!run) return;
    g.strokeStyle = HOW.drive.ink; g.lineWidth = 2; g.setLineDash([6, 6]);
    g.beginPath();
    for (let i = 0; i <= run.ticks; i += 4) g.lineTo(c.toScreenX(run.x[i]!), c.toScreenY(run.y[i]!));
    g.stroke(); g.setLineDash([]);
  }

  /** A quiet shading of the ground that it can probably get to. */
  private drawReach(g: CanvasRenderingContext2D): void {
    const p = this.reach.points, c = this.cam, { w, h } = this.host.size();
    if (!p) return;
    g.save();
    g.lineCap = 'butt'; g.setLineDash([]); const wide = Math.max(9, Math.min(16, 16 * c.k));
    g.strokeStyle = 'rgba(165,217,119,.26)'; g.lineWidth = wide;
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) {
      const x = c.toScreenX(p[i]!), y = c.toScreenY(p[i + 1]!) + wide / 2, j = i + 2;
      if (x < -40 || x > w + 40 || y < -20 || y > h + 20) continue;
      // (Neighbours are joined, so that it follows the ground.)
      const on = j < p.length && Math.abs(p[j]! - p[i]!) < 45 && Math.abs(p[j + 1]! - p[i + 1]!) < 40;
      if (on) { g.moveTo(x, y); g.lineTo(c.toScreenX(p[j]!), c.toScreenY(p[j + 1]!) + wide / 2); } else { const e = Math.max(2, 9 * c.k); g.moveTo(x - e, y); g.lineTo(x + e, y); }
    }
    g.stroke();
    g.restore();
  }

  /** How far the picture, where it is going, would have to come down for no flag to lie under a panel of its upper half; 0: none does. */
  covered(): number {
    const c = this.cam, up = this.host.walls(true).filter(w => w.top < c.h / 2);
    let d = 0;
    for (const s of this.list) {
      const x = (s.x - c.tx) * c.tk + c.w / 2, y = (s.y - c.ty) * c.tk + c.h / 2, top = y - this.pole(s, c.tk);
      for (const w of up) if (x + CLOTH.w + 6 > w.left && x - 12 < w.right && top < w.bottom + 4 && y > w.top) d = Math.max(d, w.bottom + 8 - top);
    }
    return d;
  }

  /** How many flags could not be tapped in the picture, where it is going: under a panel or a button, or outside. */
  hidden(): number {
    const c = this.cam, walls = this.host.walls(true), v = this.host.view(), near = 16;
    return this.list.filter((s) => {
      const x = (s.x - c.tx) * c.tk + c.w / 2 + CLOTH.w / 2, y = (s.y - c.ty) * c.tk + c.h / 2 - this.pole(s, c.tk) + CLOTH.h / 2;
      return x < v.l + near || x > c.w - v.r - near || y < near || y > c.h - v.b - near || walls.some(w => x > w.left - near && x < w.right + near && y > w.top - near && y < w.bottom + near);
    }).length;
  }

  /** The box around the rig, the stops and the ground it can reach, for the picture; not more than so far to each side. */
  extent(most: number): { x0: number; y0: number; x1: number; y1: number } {
    const r = this.ed.rig, x = [r.x - most * 0.4, r.x + most * 0.4], y = [r.y - 60, r.y + 60];
    const take = (px: number, py: number): void => { if (Math.abs(px - r.x) <= most && Math.abs(py - r.y) <= most * 0.5) { x.push(px); y.push(py); } };
    const p = this.reach.points;
    if (p) for (let i = 0; i < p.length; i += 2) take(p[i]!, p[i + 1]!);
    for (const s of this.list) { x.push(s.x); y.push(s.y); }
    return { x0: Math.min(...x), y0: Math.min(...y), x1: Math.max(...x), y1: Math.max(...y) };
  }
}
