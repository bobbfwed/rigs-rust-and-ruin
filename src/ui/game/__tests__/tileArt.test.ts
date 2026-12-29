// The small pictures of parts are read out of their canvases. From the graphics chip that took Firefox a tenth of a second and more for each.
import { expect, it } from 'vitest';
import { fakeCanvas, installFakeDom } from '../../../render/__tests__/fakeCanvas';

it('every canvas they are made of is kept in ordinary memory', async () => {
  installFakeDom();
  const asked: unknown[] = [];
  (globalThis as unknown as { document: unknown }).document = { createElement: (): unknown => { const c = fakeCanvas(), get = c.getContext.bind(c) as () => unknown; return Object.assign(c, { getContext: (_: string, o?: unknown): unknown => { asked.push(o); return get(); }, toDataURL: (): string => 'data:' }); } };
  (globalThis as unknown as { window: unknown }).window ??= { devicePixelRatio: 1 };
  const { tilePicture } = await import('../tileArt');
  for (const kind of ['cannon', 'track', 'tank', 'timber'] as const) tilePicture(kind, 30, 20);
  expect(asked.length).toBeGreaterThan(4);
  expect(asked.every(o => (o as { willReadFrequently?: boolean } | undefined)?.willReadFrequently === true)).toBe(true);
});
