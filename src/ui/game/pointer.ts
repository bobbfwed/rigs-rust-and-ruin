// Mouse and touch on the world: one drag at a time, followed on the window so that it goes on over the
// panels; two fingers move and zoom. What a drag does is up to its owner.

export interface Drag {
  move(x: number, y: number): void;
  up(x: number, y: number): void;
  cancel(): void;
  /** It moves the picture: the camera must not. */
  pans?: boolean;
}
export interface Press { id: number; touch: boolean; x0: number; y0: number }

/** How far above the finger the thing being placed is, so that the hand does not hide it. */
export const LIFT = 58;
/** Comes on over the first bit of the way, so the thing does not jump. */
export function lifted(p: Press, x: number, y: number): { x: number; y: number } {
  return p.touch ? { x, y: y - LIFT * Math.min(1, Math.hypot(x - p.x0, y - p.y0) / 36) } : { x, y };
}

export interface PointerHost {
  /** A press on the world. Null: nothing to do with it. */
  press(p: Press, button: number): Drag | null;
  pinch(dx: number, dy: number, factor: number, x: number, y: number): void;
  wheel(x: number, y: number, factor: number): void;
  /** Something with buttons has only just appeared where the hands were busy: what is pressed now was meant for what was there before. `since`: ms since the press before this one. */
  fresh(since: number): boolean;
  /** Anything about a drag changed. */
  changed(): void;
}

export class Pointers {
  drag: Drag | null = null;
  press: Press | null = null;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private two: { d: number; x: number; y: number } | null = null;
  private readonly off: (() => void)[] = [];
  private pressed: EventTarget | null = null;
  private pressedAt = -1e9;

  constructor(private readonly canvas: HTMLElement, root: HTMLElement, private readonly host: PointerHost) {
    const on = <E extends Event>(el: EventTarget, type: string, fn: (e: E) => void, opts?: AddEventListenerOptions): void => {
      el.addEventListener(type, fn as EventListener, opts);
      this.off.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    on<PointerEvent>(canvas, 'pointerdown', e => this.down(e));
    on<PointerEvent>(window, 'pointermove', e => this.move(e));
    on<PointerEvent>(window, 'pointerup', e => this.release(e, true));
    on<PointerEvent>(window, 'pointercancel', e => this.release(e, false));
    on<WheelEvent>(canvas, 'wheel', e => { e.preventDefault(); host.wheel(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    on(root, 'contextmenu', e => e.preventDefault());
    // A phone's browser must neither scroll nor zoom the page away under the game.
    on<TouchEvent>(root, 'touchmove', e => { if (e.cancelable && !(e.target as Element).closest?.('.scrolls, .scrolls-x, input, textarea')) e.preventDefault(); }, { passive: false });
    on(root, 'gesturestart', e => e.preventDefault());
    // The browser sends a click after a touch ends. What the touch opened may by then be under the
    // finger, so a click only counts where the press began (detail 0: keyboard), and only if that was no stray press.
    on<PointerEvent>(root, 'pointerdown', e => { const now = performance.now(); this.pressed = this.host.fresh(now - this.pressedAt) ? null : e.target; this.pressedAt = now; }, { capture: true });
    on<MouseEvent>(root, 'click', e => {
      const from = this.pressed as Node | null, to = e.target as Node;
      if (e.detail > 0 && (!from || (from !== to && !to.contains(from) && !from.contains(to)))) { e.stopPropagation(); e.preventDefault(); }
    }, { capture: true });
  }

  /** Starts a drag that began on something else than the world (a palette button, the timeline). */
  begin(e: PointerEvent, make: (p: Press) => Drag): void {
    if (this.drag) return;
    this.press = { id: e.pointerId, touch: e.pointerType !== 'mouse', x0: e.clientX, y0: e.clientY };
    this.drag = make(this.press);
    this.host.changed();
  }

  /** Another drag takes over the running press. */
  swap(d: Drag): void { this.drag = d; }

  /** Taken as if the hand had let go right where it is. */
  finish(): void {
    const d = this.drag, at = this.press && this.fingers.get(this.press.id);
    this.drag = null;
    this.press = null;
    d?.up(at?.x ?? 0, at?.y ?? 0);
    this.host.changed();
  }

  cancel(): void {
    const d = this.drag;
    this.drag = null;
    this.press = null;
    d?.cancel();
  }

  private down(e: PointerEvent): void {
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.fingers.size === 2 && e.pointerType !== 'mouse') {
      this.cancel();
      this.two = this.span();
      this.host.changed();
      return;
    }
    if (this.drag || this.fingers.size > 1) return;
    const press: Press = { id: e.pointerId, touch: e.pointerType !== 'mouse', x0: e.clientX, y0: e.clientY };
    this.press = press;
    this.drag = this.host.press(press, e.button);
    if (!this.drag) this.press = null;
    this.host.changed();
  }

  private span(): { d: number; x: number; y: number } {
    const [a, b] = [...this.fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private move(e: PointerEvent): void {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.two && this.fingers.size >= 2) {
      const was = this.two;
      this.two = this.span();
      this.host.pinch(this.two.x - was.x, this.two.y - was.y, this.two.d / was.d, this.two.x, this.two.y);
      return;
    }
    if (this.drag && this.press?.id === e.pointerId) { this.drag.move(e.clientX, e.clientY); this.host.changed(); }
  }

  private release(e: PointerEvent, ok: boolean): void {
    this.fingers.delete(e.pointerId);
    if (this.two) { if (this.fingers.size === 0) this.two = null; return; }
    if (!this.drag || this.press?.id !== e.pointerId) return;
    const d = this.drag;
    this.drag = null;
    this.press = null;
    if (ok) d.up(e.clientX, e.clientY); else d.cancel();
    this.host.changed();
  }

  dispose(): void { for (const f of this.off) f(); this.cancel(); }
}
