import { describe, expect, it } from 'vitest';
import { RATE, loudness, peak } from '../dsp';
import { limitCurve } from '../player';
import { KINDS, KIND_OF, MEMBERS, SOUND, SOUNDS, SOUND_IDS, bake, bakeOrder, isUi } from '../sounds';
import type { SoundId } from '../sounds';

const made = new Map<string, Float32Array>();
const take = (id: SoundId, k = 0): Float32Array => {
  const key = `${id}:${k}`;
  let x = made.get(key);
  if (!x) { x = bake(SOUND[id], k); made.set(key, x); }
  return x;
};
const loud = (id: SoundId): number => loudness(take(id));

describe('the sounds themselves', () => {
  it('are all there: finite, heard, not clipped, as loud as their row says, silent at the ends', () => {
    for (const id of SOUND_IDS) for (let k = 0; k < SOUNDS[SOUND[id]]!.takes; k++) {
      const x = take(id, k);
      const p = peak(x);
      expect(Number.isFinite(p), id).toBe(true);
      expect(p, id).toBeGreaterThan(0.03);
      expect(p, id).toBeLessThan(1);
      expect(Math.abs(loudness(x) - SOUNDS[SOUND[id]]!.db), id).toBeLessThan(1.5);
      if (SOUNDS[SOUND[id]]!.loop) continue;
      expect(Math.abs(x[0]!), id).toBeLessThan(0.02);
      expect(Math.abs(x[x.length - 1]!), id).toBeLessThan(0.02);
      expect(x.length / RATE, id).toBeLessThan(5.1);
    }
  }, 60000);

  it('repeat without a seam', () => {
    for (const id of SOUND_IDS) {
      if (!SOUNDS[SOUND[id]]!.loop) continue;
      const x = take(id);
      let step = 0;
      for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i]! - x[i - 1]!));
      expect(Math.abs(x[0]! - x[x.length - 1]!), id).toBeLessThanOrEqual(step);
    }
  });

  it('stand in a sensible order: Core lost, howitzer, cannon, creaks, interface', () => {
    expect(loud('coreLost')).toBeGreaterThan(loud('howitzer') + 2);
    for (const id of SOUND_IDS) if (id !== 'coreLost') expect(loud('coreLost'), id).toBeGreaterThan(loud(id) + 2);
    expect(loud('howitzer')).toBeGreaterThan(loud('cannon') + 1);
    const creaks: SoundId[] = ['creakTimber', 'creakSteel', 'creakStone', 'creakCable'];
    for (const c of creaks) {
      expect(loud('cannon')).toBeGreaterThan(loud(c) + 6);
      for (const u of ['placeTimber', 'placeSteel', 'placeStone', 'placeCable', 'placePlate', 'placeReactive', 'order', 'remove'] as const) expect(loud(c)).toBeGreaterThan(loud(u));
    }
  });

  it('are the same every time they are made', () => {
    expect(Array.from(bake(SOUND.snapSteel, 1).slice(0, 500))).toEqual(Array.from(take('snapSteel', 1).slice(0, 500)));
  });

  it('are made once each, the interface first', () => {
    const jobs = bakeOrder();
    expect(jobs.length).toBe(SOUNDS.reduce((n, r) => n + r.takes, 0));
    expect(new Set(jobs.map((j) => j.sound * 10 + j.take)).size).toBe(jobs.length);
    expect(jobs.findIndex((j) => j.sound === SOUND.order)).toBeLessThan(jobs.findIndex((j) => j.sound === SOUND.cannon));
  });
});

it('every sound follows one volume of the settings', () => {
  const all = KINDS.flatMap((k) => MEMBERS[k]);
  expect([...all].sort()).toEqual([...SOUND_IDS].sort());
  // (Those of the interface go another way to the loudspeaker.)
  for (const id of SOUND_IDS) expect(KIND_OF[SOUND[id]] === 'ui', id).toBe(isUi(SOUND[id]));
  expect([KIND_OF[SOUND.coreLost], KIND_OF[SOUND.groan], KIND_OF[SOUND.wind]]).toEqual(['battle', 'engines', 'wind']);
});

it('the limit at the end leaves quiet sound alone and never reaches full scale', () => {
  const c = limitCurve();
  const mid = (c.length - 1) / 2;
  expect(c[mid]).toBe(0);
  expect(c[mid + 100]).toBeCloseTo((100 / mid) * 4, 5);
  for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThanOrEqual(c[i - 1]!);
  expect(c[c.length - 1]).toBeLessThan(0.98);
  expect(c[0]).toBeGreaterThan(-0.98);
});
