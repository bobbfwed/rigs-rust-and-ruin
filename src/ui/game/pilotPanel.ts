// The buttons of the pilot (pilot.ts): under both thumbs on a phone, with their keys on a desktop. Each button has
// its own finger, so that one can drive, aim and fire at once.

import { append, h, morph } from '../dom';
import type { Child } from '../dom';
import { loaded } from '../../sim/index';
import type { Combat, JointKey, PartId } from '../../sim/index';
import { art } from './pictures';
import type { Art } from './pictures';
import { HOP_LEAST, gauges, hasGun, kindOf } from './pilot';
import type { Hold, Pilot } from './pilot';
import { tilePicture } from './tileArt';
import { isGuard, isWeapon, lanesOf } from './timelineMath';

/** What the panel asks of the screen. */
export interface PilotHost { eject(): void; surge(): void; changed(): void; seat(): number; battle(): Combat | null; touch: boolean; back(): void; /** The ruin is near: which way to go, in a few words. */ danger(): { text: string; dir: -1 | 0 | 1 } | null; /** How it all works, the first time. */ lesson(): string | null }

/** The picture on the button of a gun. */
export const gunPicture = (kind: PartId): string => tilePicture(kind, 30, 20);

/** Radius of the aiming pad; near its middle the power is least. */
const PAD = 62;

export class PilotPanel {
  readonly el = h('div', { class: 'pilot', hidden: true });
  private readonly left = h('div', { class: 'pilot-left' });
  private readonly right = h('div', { class: 'pilot-right' });
  private readonly act = h('div', { class: 'pilot-act' });
  private readonly row = h('div', { class: 'pilot-row' });
  private readonly pad = h('div', { class: 'pilot-pad', attrs: { 'data-do': 'aim-pad', role: 'slider', 'aria-label': 'Aim' } }, h('i'), h('b'));
  private readonly fingers = new Map<number, { up: (e: PointerEvent | null) => void; move?: (e: PointerEvent) => void }>();
  /** What the buttons that are only pressed do, by their name. */
  private readonly runs = new Map<string, () => void>();
  private key = '';
  private readonly off: (() => void)[] = [];

  constructor(private readonly p: Pilot, private readonly host: PilotHost) {
    this.right.append(this.act, this.pad);
    this.el.append(this.left, this.row, this.right);
    this.el.addEventListener('pointerdown', e => this.down(e));
    // (On the window: a button may be gone, or the finger beside it, when it is let go.)
    const on = (type: 'pointerup' | 'pointercancel', fn: (e: PointerEvent) => void): void => { window.addEventListener(type, fn); this.off.push(() => window.removeEventListener(type, fn)); };
    on('pointerup', e => this.up(e.pointerId, e));
    on('pointercancel', e => this.up(e.pointerId, null));
    this.el.addEventListener('pointermove', e => this.fingers.get(e.pointerId)?.move?.(e));
    // A browser makes clicks only of the first finger, so fingers and the mouse count when they are let go; this is for the keyboard.
    this.el.addEventListener('click', (e) => { const id = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do; if (e.detail === 0 && id) this.run(id); });
    this.el.addEventListener('scroll', () => this.more(), true);
    this.el.addEventListener('contextmenu', e => e.preventDefault());
  }

  dispose(): void { for (const f of this.off) f(); }

  private run(id: string): void { const f = this.runs.get(id); if (!f) return; f(); this.host.changed(); }

  /** Whether the row of tools goes on beyond its left or right end. */
  private more(): void {
    const t = this.row.querySelector<HTMLElement>('.pilot-tools');
    if (!t) return;
    t.classList.toggle('more-l', t.scrollLeft > 3);
    t.classList.toggle('more-r', t.scrollLeft + t.clientWidth < t.scrollWidth - 3);
  }

  private down(e: PointerEvent): void {
    const b = (e.target as Element).closest<HTMLElement>('[data-hold],[data-do]');
    if (!b || e.button === 2) return;
    e.preventDefault();
    this.host.back();
    if (!b.dataset.hold && b !== this.pad) {
      // Pressed only: it counts if the finger is let go on it. (If the row is pulled along instead, the browser cancels it.)
      const id = b.dataset.do!;
      this.fingers.set(e.pointerId, { up: (q) => { if (q && document.elementFromPoint(q.clientX, q.clientY)?.closest<HTMLElement>('[data-do]')?.dataset.do === id) this.run(id); } });
      return;
    }
    try { b.setPointerCapture(e.pointerId); } catch { /* a made-up event of a test */ }
    const hold = b.dataset.hold as Hold | undefined;
    if (hold) {
      this.p.hold(hold, true);
      this.fingers.set(e.pointerId, { up: () => this.p.hold(hold, false) });
    } else if (b === this.pad) {
      const at = (q: PointerEvent): void => {
        const r = this.pad.getBoundingClientRect(), dx = q.clientX - (r.left + r.width / 2), dy = q.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy);
        if (d > 7) this.p.aim = { angle: ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360, power: Math.max(10, Math.min(100, ((d - 10) / (PAD - 10)) * 100)) };
        this.host.changed();
      };
      at(e);
      this.fingers.set(e.pointerId, { up: () => undefined, move: at });
    }
    this.host.changed();
  }
  private up(id: number, e: PointerEvent | null): void { const f = this.fingers.get(id); if (!f) return; this.fingers.delete(id); f.up(e); this.host.changed(); }

  /** Every frame of a battle; the buttons are made anew only when something about them has changed. */
  render(small: boolean): void {
    const p = this.p, c = this.host.battle(), seat = this.host.seat(), on = c !== null && p.mode !== 'none';
    this.el.hidden = !on;
    if (!on) { this.key = ''; return; }
    const g = gauges(c, seat), rig = c.rigs[seat]!;
    const guns = p.mode === 'rig' ? rig.parts.filter(q => isWeapon(q.kind)) : [], load = guns.map(q => (hasGun(c, seat, q.at) ? Math.round(loaded(c, seat, q.at) * 20) : -20));
    const near = this.host.danger(), lesson = p.mode === 'rig' ? this.host.lesson() : null;
    const key = [near ? `${near.text}${near.dir}` : '', p.mode, small, [...p.held].join(), p.upright, p.lying, lesson, p.guards, p.guns.join(), p.armed('eject'), p.armed('surge'), Math.round(g.jump * 20), Math.round(g.guard / 30), g.fuel, load.join(), Math.round(g.core * 50)].join('|');
    const aims = p.mode === 'rig' && this.host.touch;
    this.pad.hidden = !aims;
    if (aims) this.showPad();
    if (key === this.key) return;
    this.key = key;
    this.el.className = `pilot is-${p.mode}`;
    const keys = !this.host.touch;
    const hold = (what: Hold, a: Art, name: string, k: string, cls = '', ring = -1): HTMLElement => h('button', {
      class: `pbtn ${cls}${p.held.has(what) ? ' down' : ''}`, style: ring >= 0 ? `--ring:${Math.round(ring * 100)}%` : '', attrs: { 'data-hold': what, 'aria-label': name, 'aria-pressed': String(p.held.has(what)) },
    }, art(a), h('small', { text: name }), keys ? h('kbd', { text: k }) : null);
    const press = (id: string, a: Art, name: string, k: string, run: () => void, cls = '', pressed = false): HTMLElement => {
      this.runs.set(id, run);
      return h('button', { class: `pbtn p-small ${cls}${pressed ? ' down' : ''}`, attrs: { 'data-do': id, 'aria-label': name, 'aria-pressed': String(pressed) } }, art(a), h('small', { text: name }), keys ? h('kbd', { text: k }) : null);
    };
    const eject = press('eject', 'eject', p.armed('eject') ? 'Eject? Press again' : 'Eject', p.mode === 'rig' ? 'X' : 'E', () => this.host.eject(), `throw-out${p.armed('eject') ? ' armed' : ''}`);
    const put = (el: HTMLElement, ...kids: Child[]): void => { const n = el.cloneNode(false) as HTMLElement; append(n, kids); morph(el, n); };
    if (p.mode === 'eject') { put(this.left); put(this.row); put(this.act, eject); return; }
    if (p.mode === 'core') {
      put(this.left, hold('left', 'left', 'Left', 'A', 'big'), hold('right', 'right', 'Right', 'D', 'big'));
      put(this.row, h('div', { class: 'bars' }, this.warn(near), this.bar('Core', g.core, `${Math.round(g.core * 100)}%`)));
      put(this.act, hold('jump', 'hop', g.jump >= 1 ? 'Jump' : 'wait', 'Space', `big loads${g.jump < 1 ? ' wait' : ''}`, g.jump));
      return;
    }
    put(this.left, h('div', { class: 'pair' }, hold('jump', 'hop', 'Hop', 'Space', `big${g.fuel < HOP_LEAST ? ' wait' : ''}`), hold('brace', 'brace', 'Brace', 'S')), h('div', { class: 'pair' }, hold('left', 'left', 'Left', 'A', 'big'), hold('right', 'right', 'Right', 'D', 'big')));
    const names = new Map(lanesOf(rig).filter(l => l.part).map(l => [l.part!.at, l.name]));
    const guards = rig.parts.some(q => isGuard(q.kind));
    put(this.row,
      lesson && h('p', { class: 'lesson', attrs: { role: 'status' }, text: lesson }),
      h('div', { class: 'bars' }, this.warn(near), this.bar('Core', g.core, `${Math.round(g.core * 100)}%`), this.bar('Jump fuel', g.fuel / g.tank, String(g.fuel))),
      h('div', { class: 'pilot-tools scrolls-x' },
        guns.map((q, i) => this.gun(c, seat, q.at, names.get(q.at) ?? '', i + 1, load[i]! / 20)),
        guns.length > 1 ? press('all-guns', 'salvo', 'All', '0', () => p.pick(c, seat, null), '', p.guns.length === guns.length) : null,
        press('upright', 'upright', p.lying && g.fuel > 0 ? (p.upright ? 'Getting up' : 'Stand up') : 'Upright', 'T', () => p.setUpright(!p.upright), p.lying && !p.upright && g.fuel > 0 ? 'calls' : '', p.upright),
        guards ? press('guards', 'guard', g.guard > 0 ? `Shield ${Math.ceil(g.guard / 60)} s` : 'Used up', 'F', () => p.setGuards(c, seat, !p.guards), g.guard > 0 ? '' : 'wait', p.guards) : null,
        press('surge', 'overcharge', p.armed('surge') ? 'Press again' : 'Overcharge', 'R', () => this.host.surge(), p.armed('surge') ? 'armed' : '')));
    this.more();
    // (Eject has a place of its own: it must be there however many guns there are.)
    put(this.act, eject, this.host.touch ? hold('fire', 'fire', 'Fire', '', 'big fire') : null);
  }

  private warn(near: { text: string; dir: -1 | 0 | 1 } | null): HTMLElement | null {
    return near && h('span', { class: 'pbar flee', attrs: { role: 'status', 'data-flee': String(near.dir) } }, near.dir < 0 ? art('left') : null, h('b', { text: near.text }), near.dir > 0 ? art('right') : near.dir === 0 ? art('upright') : null);
  }
  private bar(name: string, part: number, text: string): HTMLElement {
    return h('span', { class: `pbar${part < 0.3 ? ' low' : ''}`, style: `--part:${Math.max(0, Math.min(100, part * 100)).toFixed(0)}%` }, h('small', { text: name }), h('b', { text }));
  }
  private gun(c: Combat, seat: number, at: JointKey, name: string, n: number, ready: number): HTMLElement {
    const on = this.p.guns.includes(at), lost = ready < 0;
    this.runs.set(`gun-${at}`, () => this.p.pick(c, seat, at));
    if (lost) return h('button', { class: 'pbtn p-small gun lost', disabled: true, attrs: { 'aria-label': `${name}, lost` } }, h('i', { class: 'pic', style: `background-image:url(${gunPicture(kindOf(c, seat, at)!)})` }), h('small', { text: 'lost' }));
    return h('button', { class: `pbtn p-small gun loads${on ? ' down' : ''}${ready < 1 ? ' wait' : ''}`, style: `--ring:${Math.round(ready * 100)}%`, attrs: { 'data-do': `gun-${at}`, 'aria-label': `${name}${ready < 1 ? ', loading' : ''}`, 'aria-pressed': String(on) } },
      h('i', { class: 'pic', style: `background-image:url(${gunPicture(kindOf(c, seat, at)!)})` }), h('small', { text: name }), this.host.touch ? null : h('kbd', { text: String(n) }));
  }

  private showPad(): void {
    const a = (this.p.aim.angle * Math.PI) / 180, d = 10 + ((PAD - 10) * this.p.aim.power) / 100;
    (this.pad.lastElementChild as HTMLElement).style.transform = `translate(${(Math.cos(a) * d).toFixed(1)}px,${(-Math.sin(a) * d).toFixed(1)}px)`;
  }
}
