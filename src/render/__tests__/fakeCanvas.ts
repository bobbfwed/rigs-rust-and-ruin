// Canvases that take every call and draw nothing, so the whole renderer can run under Node.

export interface FakeCounts {
  drawImage: number;
}
export const calls: FakeCounts = { drawImage: 0 };

function fakeContext(canvas: { width: number; height: number }): object {
  const state: Record<string, unknown> = { canvas };
  const gradient = { addColorStop: (): void => undefined };
  const pattern = { setTransform: (): void => undefined };
  const picture = (w: number, h: number): object => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  const nothing = (): void => undefined;
  const known: Record<string, unknown> = {
    drawImage: (): void => { calls.drawImage++; },
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => pattern,
    createImageData: picture,
    getImageData: (_x: number, _y: number, w: number, h: number) => picture(w, h),
    measureText: (s: string) => ({ width: s.length * 7 }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  return new Proxy(state, {
    get: (t, k: string) => (k in t ? t[k] : known[k] ?? nothing),
    set: (t, k: string, v): boolean => { t[k] = v; return true; },
  });
}

export function fakeCanvas(width = 300, height = 150): HTMLCanvasElement {
  const c = { width, height, style: {}, getContext: (): object => g };
  const g = fakeContext(c);
  return c as unknown as HTMLCanvasElement;
}

/** Puts the few browser things the renderer needs into the global scope. */
export function installFakeDom(): void {
  const scope = globalThis as unknown as Record<string, unknown>;
  scope['document'] = { createElement: (): HTMLCanvasElement => fakeCanvas() };
  scope['DOMMatrix'] = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
  scope['Path2D'] = class { moveTo(): void {} lineTo(): void {} arc(): void {} closePath(): void {} rect(): void {} };
}
