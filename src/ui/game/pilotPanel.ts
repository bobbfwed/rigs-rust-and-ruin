// The buttons of the pilot (pilot.ts): under both thumbs on a phone, with their keys on a desktop. Each button has
// its own finger, so that one can drive, aim and fire at once.

import { append, h, morph } from '../dom';
import type { Child } from '../dom';
import { FUEL_PER_TANK, FUEL_TANK, loaded } from '../../sim/index';
import { flightArt, shortOf } from './flightSigns';
import { GEAR_TITLE } from './fitPanel';
import type { Combat, JointKey, PartId } from '../../sim/index';
import { art } from './pictures';
import type { Art } from './pictures';
import { HOP_LEAST, gauges, hasGun, kindOf, nextShot, surgeOf, takesRepeat, targets } from './pilot';
import type { Gauges, Hold, Pilot } from './pilot';
import { RING_R, RingThumb, ringRadius } from './ring';
import { STICK_R, Thumb } from './stick';
import { tilePicture } from './tileArt';
import { isGuard, isWeapon, lanesOf } from './timelineMath';
import { CoreHits, corePoints } from './coreText';
import { putPlaces } from './touchPlaces';
import { padUse } from '../pad/inUse';
import type { KeyAction, Settings, TouchId } from '../../settings';

/** What the panel asks of the screen. */
export interface PilotHost { eject(): void; surge(): void; /** The Auto button. */ auto(): void; /** Whether the aiming ring fires at its rim, and the switch for it. */ rim(): boolean; setRim(on: boolean): void; changed(): void; seat(): number; battle(): Combat | null; /** Played with fingers right now: the stick and the ring are there. Else the buttons say their key. */ touch: boolean; /** What stands on the key for this, or on the button of the controller. */ label(a: KeyAction): string; /** Where the player wants the buttons on the glass. */ places(): Settings['touch']['places']; /** The buttons that the player has taken off the glass. */ gone(): readonly TouchId[]; back(): void; /** The ruin is near: which way to go, in a few words. */ danger(): { text: string; dir: -1 | 0 | 1 } | null; /** How it all works, the first time. */ lesson(): string | null }

/** The picture on the button of a gun. */
export const gunPicture = (kind: PartId): string => tilePicture(kind, 30, 20);

const AGAIN = 'Press again';
/** Leaves room for the longest words a button can show, so that neither it nor its neighbours ever move while they change: a thumb finds them without looking. */
const wide = (b: HTMLElement, ...words: string[]): HTMLElement => { b.querySelector('small')!.dataset.wide = words.join('\n'); return b; };

/** The middle of the stick, from the left and lower edge of its field. */
const REST = 66;

export class PilotPanel {
  readonly el = h('div', { class: 'pilot', hidden: true });
  /** The field of the stick on a phone, a little larger than the stick, which stays where it is. It drives, and flies (stick.ts). */
  private readonly stick = h('div', { class: 'pilot-stick', hidden: true, attrs: { 'data-do': 'stick', 'data-place': 'stick', role: 'slider', 'aria-label': 'Drive' } }, h('span', null, art('left'), art('right'), flightArt('thrust'), h('b')));
  private readonly left = h('div', { class: 'pilot-left' });
  private readonly right = h('div', { class: 'pilot-right' });
  private readonly act = h('div', { class: 'pilot-act' });
  private readonly row = h('div', { class: 'pilot-row' });
  /** The aiming ring (ring.ts): a circle at the power with which its rim fires, a dot in the middle, the knob. */
  private readonly pad = h('div', { class: 'pilot-pad', attrs: { 'data-do': 'aim-pad', 'data-place': 'ring', role: 'slider', 'aria-label': 'Aim' } }, h('u', { hidden: true }), h('i'), h('b'));
  /** The switch over the ring: whether its rim fires. */
  private readonly rim = h('button', { class: 'pbtn pilot-rim', attrs: { 'data-do': 'rim', 'data-place': 'rim', 'aria-label': 'The rim of the aiming ring fires' } }, art('rim'), h('small'));
  private ring: RingThumb | null = null;
  private readonly fingers = new Map<number, { up: (e: PointerEvent | null) => void; move?: (e: PointerEvent) => void }>();
  /** What the buttons that are only pressed do, by their name. */
  private readonly runs = new Map<string, () => void>();
  private key = '';
  private readonly hits = new CoreHits();
  private readonly off: (() => void)[] = [];

  constructor(private readonly p: Pilot, private readonly host: PilotHost) {
    this.right.append(this.act, this.pad, this.rim);
    this.runs.set('rim', () => this.host.setRim(!this.host.rim()));
    this.el.append(this.stick, this.left, this.row, this.right);
    this.el.addEventListener('pointerdown', e => this.down(e));
    // (On the window: a button may be gone, or the finger beside it, when it is let go.)
    const on = (type: 'pointerup' | 'pointercancel', fn: (e: PointerEvent) => void): void => { window.addEventListener(type, fn); this.off.push(() => window.removeEventListener(type, fn)); };
    on('pointerup', e => this.up(e.pointerId, e));
    on('pointercancel', e => this.up(e.pointerId, null));
    this.el.addEventListener('pointermove', e => this.fingers.get(e.pointerId)?.move?.(e));
    // What is held belongs to the finger until it is lifted: the browser must not make a long press, a menu or a pull of the row out of it, and take it away.
    this.el.addEventListener('touchstart', (e) => { if (e.cancelable && (e.target as Element).closest('[data-hold],.pilot-pad,.pilot-stick')) e.preventDefault(); }, { passive: false });
    // A browser makes clicks only of the first finger, so fingers and the mouse count when they are let go; this is for the keyboard.
    this.el.addEventListener('click', (e) => { const id = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do; if (e.detail === 0 && id) this.run(id); });
    this.el.addEventListener('scroll', () => this.more(), true);
    this.el.addEventListener('contextmenu', e => e.preventDefault());
  }

  dispose(): void { for (const f of this.off) f(); }
  /** The guns are chosen by the digits: only on a keyboard. */
  private get numbers(): boolean { return !this.host.touch && !padUse.on; }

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
    const by = `finger${e.pointerId}`;
    if (!b.dataset.hold && b !== this.pad && b !== this.stick) {
      // Pressed only: it counts if the finger is let go on it. (If the row is pulled along instead, the browser cancels it.)
      const id = b.dataset.do!;
      this.fingers.set(e.pointerId, { up: (q) => { if (q && document.elementFromPoint(q.clientX, q.clientY)?.closest<HTMLElement>('[data-do]')?.dataset.do === id) this.run(id); } });
      return;
    }
    try { b.setPointerCapture(e.pointerId); } catch { /* a made-up event of a test */ }
    const hold = b.dataset.hold as Hold | undefined;
    if (hold) {
      this.p.hold(hold, true, by);
      const up = (): void => this.p.hold(hold, false, by);
      this.fingers.set(e.pointerId, {
        up,
        move: (q) => {
          // (A mouse whose button was let go where the page could not see it.)
          if (q.pointerType === 'mouse' && q.buttons === 0) { this.up(q.pointerId, null); return; }
          // The page may have let go of everything because it lost the focus for a moment. The finger is still there: on with it, as with the stick. (Not a hop: that would start by itself.)
          if (!this.p.holds(hold, by) && (hold === 'fire' || hold === 'brace' || takesRepeat(hold, this.p.jumpGoesOn))) { this.p.hold(hold, true, by); this.host.changed(); }
        },
      });
    } else if (b === this.stick) {
      // (The stick may be larger than it was made: what the thumb does is counted in its own pixels.)
      const box = this.stick.getBoundingClientRect(), k = box.width / this.stick.offsetWidth || 1, mid = { x: box.left + REST * k, y: box.bottom - REST * k }, thumb = new Thumb(this.p, by, 0, 0);
      let size = `${window.innerWidth}x${window.innerHeight}`, last = { x: e.clientX, y: e.clientY };
      const at = (q: PointerEvent): void => {
        const now = `${window.innerWidth}x${window.innerHeight}`;
        if (now !== size) { size = now; mid.x += q.clientX - last.x; mid.y += q.clientY - last.y; }
        last = { x: q.clientX, y: q.clientY };
        const dx = (q.clientX - mid.x) / k, dy = (q.clientY - mid.y) / k;
        thumb.move(dx, dy);
        this.showStick(dx, this.p.flies ? dy : 0, thumb.side, thumb.lift);
      };
      at(e);
      this.fingers.set(e.pointerId, { up: () => { thumb.up(); this.showStick(); }, move: (q) => { at(q); this.host.changed(); } });
    } else if (b === this.pad) {
      const r = this.pad.getBoundingClientRect(), k = r.width / this.pad.offsetWidth || 1, mid = { x: r.left + r.width / 2, y: r.top + r.height / 2 }, ring = new RingThumb(this.p, by, () => this.host.rim());
      let size = `${window.innerWidth}x${window.innerHeight}`, last = { x: e.clientX, y: e.clientY };
      const at = (q: PointerEvent): void => {
        // (Full screen comes or goes: the page has moved under the thumb, not the thumb over the ring. It must not fire by that.)
        const now = `${window.innerWidth}x${window.innerHeight}`;
        if (now !== size) { size = now; mid.x += q.clientX - last.x; mid.y += q.clientY - last.y; }
        last = { x: q.clientX, y: q.clientY };
        ring.move((q.clientX - mid.x) / k, (q.clientY - mid.y) / k, performance.now());
        this.host.changed();
      };
      this.ring?.up();
      this.ring = ring;
      at(e);
      this.fingers.set(e.pointerId, { up: () => { ring.up(); if (this.ring === ring) this.ring = null; }, move: at });
    }
    this.host.changed();
  }
  private up(id: number, e: PointerEvent | null): void { const f = this.fingers.get(id); if (!f) return; this.fingers.delete(id); f.up(e); this.host.changed(); }

  /** Every frame of a battle; the buttons are made anew only when something about them has changed. */
  render(small: boolean): void {
    const p = this.p, c = this.host.battle(), seat = this.host.seat(), on = c !== null && p.mode !== 'none';
    if (p.mode === 'rig') this.ring?.look(performance.now());
    this.el.hidden = !on;
    if (!on) { this.key = ''; if (c === null) this.hits.reset(); return; }
    const g = gauges(c, seat), rig = c.rigs[seat]!;
    const guns = p.mode === 'rig' ? rig.parts.filter(q => isWeapon(q.kind)) : [], load = guns.map(q => (hasGun(c, seat, q.at) ? Math.round(loaded(c, seat, q.at) * 20) : -20));
    this.hits.look(g.core);
    const next = p.mode === 'rig' ? nextShot(c, seat, p.guns) : null, shot = next === 'off' ? null : next, none = next === 'off' ? 'Off' : 'No gun';
    const near = this.host.danger(), lesson = p.mode === 'rig' ? this.host.lesson() : null;
    const beam = surgeOf(c, seat);
    const places = this.host.places(), key = [this.host.touch, this.host.label('fire'), this.host.label('left'), beam, near ? `${near.text}${near.dir}` : '', p.mode, small, [...p.held].join(), p.gear, p.lying || p.stuck, Math.round(g.level * 20), g.levelling, p.auto, g.righting, lesson, p.guards, p.stopped, p.guns.join(), p.armed('eject'), p.armed('surge'), g.jump, Math.round(g.hop * 20), Math.round(g.guard / 30), g.fuel, g.dry, g.most, p.flies, p.air, p.coming, load.join(), shot ? Math.ceil(shot.ticks / 6) : none, p.allGuns, this.hits.count, corePoints(g.core)].join('|');
    const aims = p.mode === 'rig' && this.host.touch;
    this.pad.hidden = this.rim.hidden = !aims;
    this.stick.hidden = !this.host.touch || (p.mode !== 'rig' && p.mode !== 'core');
    if (aims) this.showPad();
    this.stick.classList.toggle('flies', p.flies);
    // (Measured only when what is to be measured may have changed: another mode, another row, another screen.)
    const laid = this.host.touch ? [p.mode, small, innerWidth, innerHeight, guns.length, lesson !== null, near !== null, p.gear].join('|') : 'keys', settle = laid !== this.laid || places !== this.placed;
    this.laid = laid; this.placed = places;
    if (key === this.key && !settle) return;
    this.key = key;
    this.draw(small, c, seat, g, rig, guns, load, shot, none, near, lesson, beam);
    if (settle) putPlaces(this.el, this.host.touch ? places : {});
    // (Out of its rig the Core has other buttons in the same places, and few enough: there all of them stay.)
    this.el.dataset.gone = this.host.touch && p.mode === 'rig' ? this.host.gone().join(' ') : '';
  }
  private laid = '';
  private placed: Settings['touch']['places'] | null = null;

  private draw(small: boolean, c: Combat, seat: number, g: Gauges, rig: NonNullable<Combat['rigs'][number]>, guns: readonly { at: JointKey; kind: PartId }[], load: readonly number[], shot: { ready: number; ticks: number } | null, none: string, near: { text: string; dir: -1 | 0 | 1 } | null, lesson: string | null, beam: ReturnType<typeof surgeOf>): void {
    const { p } = this;
    this.el.className = `pilot is-${p.mode}`;
    const keys = !this.host.touch, label = (a: KeyAction): string => this.host.label(a), at = (id: string, el: HTMLElement): HTMLElement => { el.dataset.place = id; return el; };
    const hold = (what: Hold, a: Art | HTMLElement, name: string, k: string, cls = '', ring = -1): HTMLElement => h('button', {
      class: `pbtn ${cls}${p.held.has(what) ? ' down' : ''}`, style: ring >= 0 ? `--ring:${Math.round(ring * 100)}%` : '', attrs: { 'data-hold': what, 'aria-label': name, 'aria-pressed': String(p.held.has(what)) },
    }, typeof a === 'string' ? art(a) : a, h('small', { text: name }), keys && k ? h('kbd', { text: k }) : null);
    const press = (id: string, a: Art, name: string, k: string, run: () => void, cls = '', pressed = false): HTMLElement => {
      this.runs.set(id, run);
      return h('button', { class: `pbtn p-small ${cls}${pressed ? ' down' : ''}`, attrs: { 'data-do': id, 'aria-label': name, 'aria-pressed': String(pressed) } }, art(a), h('small', { text: name }), keys && k ? h('kbd', { text: k }) : null);
    };
    const eject = wide(press('eject', 'eject', p.armed('eject') ? AGAIN : 'Eject', label('eject'), () => this.host.eject(), `throw-out${p.armed('eject') ? ' armed' : ''}`), AGAIN);
    if (p.armed('eject')) eject.setAttribute('aria-label', `Eject? ${AGAIN}`);
    at('eject', eject);
    const put = (el: HTMLElement, ...kids: Child[]): void => { const n = el.cloneNode(false) as HTMLElement; append(n, kids); morph(el, n); };
    if (p.mode === 'eject') { put(this.left); put(this.row); put(this.act, eject); return; }
    if (p.mode === 'core') {
      put(this.left, keys ? [hold('left', 'left', 'Left', label('left'), 'big'), hold('right', 'right', 'Right', label('right'), 'big')] : null);
      put(this.row, at('bars', h('div', { class: 'bars' }, this.warn(near), this.coreBar(g.core))));
      // (Nothing to wait for: it is only dim while the Core is in the air. Held, it jumps at every landing.)
      // (It is where Fire was: the thumb is there already.)
      put(this.act, at('fire', hold('jump', 'hop', 'Jump', label('fire'), `big${g.jump ? '' : ' wait'}`)));
      return;
    }
    // (Thrusters that lift the rig burn for as long as it is held; else it is a hop, which has to load again.)
    const hop = p.flies ? hold('jump', flightArt('thrust'), g.dry ? 'No fuel' : 'Thrust', label('jump'), `big thrust${g.dry ? ' wait' : ''}`)
      : hold('jump', 'hop', 'Hop', label('jump'), `big loads${g.fuel < HOP_LEAST || g.hop < 1 ? ' wait' : ''}`, g.hop), brace = hold('brace', 'brace', 'Brace', label('brace'), keys ? '' : 'big');
    at('jump', hop); at('brace', brace);
    put(this.left, keys ? [h('div', { class: 'pair' }, hop, brace), h('div', { class: 'pair' }, hold('left', 'left', 'Left', label('left'), 'big'), hold('right', 'right', 'Right', label('right'), 'big'))] : [hop, brace]);
    const names = new Map(lanesOf(rig).filter(l => l.part).map(l => [l.part!.at, l.name]));
    const picks = guns.map((q, i) => this.gun(c, seat, q.at, names.get(q.at) ?? '', i + 1, load[i]! / 20));
    const shield = rig.parts.some(q => isGuard(q.kind)) ? wide(press('guards', 'guard', g.guard > 0 ? `Shield ${Math.ceil(g.guard / 60)} s` : 'Used up', label('guards'), () => p.setGuards(c, seat, !p.guards), g.guard > 0 ? '' : 'wait', p.guards), 'Shield 20 s', 'Used up') : null;
    // How many shells they have stopped so far: one has to know whether they are worth their money.
    if (shield && p.stopped > 0) { shield.append(h('b', { class: 'stopped', attrs: { 'data-stopped': String(p.stopped) }, text: String(p.stopped) })); shield.setAttribute('aria-label', `${shield.getAttribute('aria-label') ?? ''}, ${p.stopped} ${p.stopped === 1 ? 'shell' : 'shells'} stopped`); }
    const armed = p.armed('surge');
    const surge = wide(press('surge', 'overcharge', beam === 'used' ? 'Used up' : beam === 'weak' ? 'Too weak' : armed ? AGAIN : 'Overcharge', label('surge'), () => this.host.surge(), `beam ${beam !== 'ready' ? 'wait' : armed ? 'armed' : `charged${load.every(n => n < 0) && targets(c) ? ' only' : ''}`}`), 'Overcharge', AGAIN);
    if (beam === 'weak') surge.setAttribute('aria-label', 'Overcharge: the Core is too weak for it');
    put(this.row,
      lesson && h('p', { class: 'lesson', attrs: { role: 'status' }, text: lesson }),
      at('bars', h('div', { class: 'bars' }, this.warn(near), this.coreBar(g.core), this.fuel(g))),
      at('tools', h('div', { class: 'pilot-tools scrolls-x' },
        guns.length > 1 ? press('all-guns', 'salvo', 'All', this.numbers ? '0' : '', () => p.pick(c, seat, null), 'all', p.allGuns) : null,
        // On a phone the row is pulled along: what sets the rig up and shields it stands at its beginning, however many guns come after. A single gun is chosen anyway, and Fire shows how it loads.
        small ? [this.level(g, press), this.auto(g, press), shield, guns.length > 1 ? picks : null] : [picks, this.level(g, press), this.auto(g, press)],
        // (On the ground push-off legs cannot lean it, in the air every rig can.)
        hold('leanl', 'leanl', 'Lean', label('leanl'), 'p-small'), hold('leanr', 'leanr', 'Lean', label('leanr'), 'p-small'),
        small ? null : shield,
        small ? null : surge)));
    this.more();
    // (Eject has a place of its own: it must be there however many guns there are.)
    // The ring around Fire fills until the next gun is ready, and the words count down to it: holding goes on, also while nothing can be seen to happen.
    const fire = hold('fire', 'fire', !shot ? none : shot.ticks > 0 ? `${(Math.ceil(shot.ticks / 6) / 10).toFixed(1)} s` : 'Fire', label('fire'), `big fire${!shot ? ' wait' : shot.ticks > 0 ? ' loading' : ''}`, shot ? shot.ready : 0);
    fire.setAttribute('aria-label', 'Fire');
    at('fire', fire);
    if (small) at('surge', surge);
    // (On a phone it stands at the edge, above the ring: in the row it was behind all the guns, and no finger can pull the row along while another one aims.)
    put(this.act, small ? surge : null, eject, fire);
  }

  /** The push-off legs, if the rig has them, and how far they have loaded. It calls when the rig lies or is stuck. */
  private level(g: Gauges, press: (id: string, a: Art, name: string, k: string, run: () => void, cls?: string, pressed?: boolean) => HTMLElement): HTMLElement | null {
    const p = this.p;
    if (p.gear !== 'legs') return null;
    const busy = g.levelling, name = busy ? 'Pushing' : g.level < 1 ? 'Loading' : 'Push up';
    // (While the balancing sets the rig up, nobody has to press anything.)
    const calls = (p.lying || p.stuck) && !busy && !g.righting && g.level >= 1;
    const b = press('level', p.gear, name, this.host.label('level'), () => p.level(), `loads${calls ? ' calls' : ''}${g.level < 1 ? ' wait' : ''}`, busy);
    b.style.setProperty('--ring', `${Math.round(g.level * 100)}%`);
    b.dataset.gear = p.gear;
    wide(b, 'Push up', 'Pushing', 'Loading');
    b.setAttribute('aria-label', `${name}: ${GEAR_TITLE[p.gear]}`);
    return b;
  }

  /** Balancing: lit while it is on, and it rocks while it sets the rig up. */
  private auto(g: Gauges, press: (id: string, a: Art, name: string, k: string, run: () => void, cls?: string, pressed?: boolean) => HTMLElement): HTMLElement {
    const { auto } = this.p, b = press('auto', 'auto', auto ? 'Auto' : 'Auto off', this.host.label('auto'), () => this.host.auto(), `auto${auto && g.righting ? ' works' : ''}`, auto);
    wide(b, 'Auto off');
    b.setAttribute('aria-label', `Balancing: ${!auto ? 'off' : g.righting ? 'setting the rig up' : 'on'}`);
    return b;
  }

  private coreBar(core: number): HTMLElement {
    const b = this.bar('Core', core, `${corePoints(core)}%`);
    b.className += ` ownbar${this.hits.flash}`;
    b.style.setProperty('--part', `${Math.max(0, Math.min(100, core * 100)).toFixed(1)}%`);
    b.style.setProperty('--was', `${Math.max(0, Math.min(100, this.hits.was * 100)).toFixed(1)}%`);
    return b;
  }
  private warn(near: { text: string; dir: -1 | 0 | 1 } | null): HTMLElement | null {
    return near && h('span', { class: 'pbar flee', attrs: { role: 'status', 'data-flee': String(near.dir) } }, near.dir < 0 ? art('left') : null, h('b', { text: near.text }), near.dir > 0 ? art('right') : near.dir === 0 ? art('upright') : null);
  }
  private bar(name: string, part: number, text: string): HTMLElement {
    return h('span', { class: `pbar${part < 0.3 ? ' low' : ''}`, style: `--part:${Math.max(0, Math.min(100, part * 100)).toFixed(0)}%` }, h('small', { text: name }), h('b', { text }));
  }
  /**
   * The fuel: a bar as wide as the rig has room for, with a mark where each tank ends. What went up with a lost tank
   * stays as a dark end. A rig that flies reads its seconds in the air, any other the units. It moves while fuel comes back.
   */
  private fuel(g: Gauges): HTMLElement {
    const all = Math.max(1, g.tank), pct = (n: number): string => `${Math.max(0, Math.min(100, (n / all) * 100)).toFixed(1)}%`, short = shortOf(g.seconds, g.fuel / Math.max(1, g.most)), back = this.p.coming && g.fuel < g.most;
    const marks: string[] = [];
    for (let q = FUEL_TANK; q < all - 1; q += FUEL_PER_TANK) marks.push(pct(q));
    const text = g.dry || g.fuel <= 0 ? 'empty' : g.seconds === null ? String(g.fuel) : `${g.seconds < 10 ? g.seconds.toFixed(1) : Math.round(g.seconds)} s`;
    return h('span', { class: `pbar fuel${short === 'no' ? '' : short === 'low' ? ' short' : ' low'}${back ? ' coming' : ''}`, style: `--part:${pct(g.fuel)};--most:${pct(g.most)}`, attrs: { 'data-fuel': String(g.fuel), 'data-most': String(g.most), role: 'img', 'aria-label': `Fuel ${g.fuel} of ${g.most}${g.seconds === null ? '' : `, ${text} in the air`}${back ? ', coming back' : ''}` } },
      marks.map(m => h('i', { class: 'mark', style: `left:${m}` })), flightArt('fuel'), h('small', { text: back ? 'Fuel +' : 'Fuel' }), h('b', { text }));
  }
  private gun(c: Combat, seat: number, at: JointKey, name: string, n: number, ready: number): HTMLElement {
    const on = this.p.guns.includes(at), lost = ready < 0;
    this.runs.set(`gun-${at}`, () => this.p.press(c, seat, at));
    if (lost) return h('button', { class: 'pbtn p-small gun lost', disabled: true, attrs: { 'aria-label': `${name}, lost` } }, h('i', { class: 'pic', style: `background-image:url(${gunPicture(kindOf(c, seat, at)!)})` }), h('small', { text: 'lost', attrs: { 'data-wide': name } }));
    return h('button', { class: `pbtn p-small gun loads${on ? ' down' : ''}${ready < 1 ? ' wait' : ''}`, style: `--ring:${Math.round(ready * 100)}%`, attrs: { 'data-do': `gun-${at}`, 'aria-label': `${name}${ready < 1 ? ', loading' : ''}`, 'aria-pressed': String(on) } },
      h('i', { class: 'pic', style: `background-image:url(${gunPicture(kindOf(c, seat, at)!)})` }), h('small', { text: name }), this.numbers ? h('kbd', { text: String(n) }) : null);
  }

  /** The knob under the thumb; without numbers: at rest. */
  private showStick(dx = 0, dy = 0, side = 0, lift = false): void {
    const base = this.stick.firstElementChild as HTMLElement, knob = base.lastElementChild as HTMLElement;
    const far = Math.max(1, Math.hypot(dx, dy) / STICK_R);
    knob.style.transform = `translate(${(dx / far).toFixed(1)}px,${(dy / far).toFixed(1)}px)`;
    base.className = `${side < 0 ? 'to-l' : side > 0 ? 'to-r' : ''}${lift ? ' to-u' : ''}`;
  }

  private showPad(): void {
    const { ring, pad, rim } = this, on = this.host.rim(), a = (this.p.aim.angle * Math.PI) / 180;
    // Under the thumb while it is there (no further than the rim), else at the aim.
    const d = ring ? Math.min(RING_R - 6, Math.hypot(ring.x, ring.y)) : ringRadius(this.p.aim.power), mark = pad.firstElementChild as HTMLElement, at = ring?.mark ?? null;
    (pad.lastElementChild as HTMLElement).style.transform = `translate(${(Math.cos(a) * d).toFixed(1)}px,${(-Math.sin(a) * d).toFixed(1)}px)`;
    mark.hidden = at === null;
    if (at !== null) mark.style.inset = `${(RING_R - ringRadius(at)).toFixed(1)}px`;
    pad.classList.toggle('armed', on);
    pad.classList.toggle('fires', ring?.fires === true);
    if (rim.getAttribute('aria-pressed') === String(on)) return;
    rim.setAttribute('aria-pressed', String(on));
    rim.classList.toggle('down', on);
    rim.lastElementChild!.textContent = on ? 'Rim fires' : 'Rim off';
  }
}
